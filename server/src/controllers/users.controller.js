const modelUser = require('../models/users.model');
const modelApiKey = require('../models/apiKey.model');
const modelOtp = require('../models/otp.model');
const { connect } = require('../config/connectDB');
const sendMailForgotPassword = require('../utils/sendMailForgotPassword');

const { AuthFailureError, BadRequestError } = require('../core/error.response');
const { OK } = require('../core/success.response');

const { createApiKey, createRefreshToken, createToken, verifyToken } = require('../services/tokenServices');

const bcrypt = require('bcrypt');
const CryptoJS = require('crypto-js');
const { jwtDecode } = require('jwt-decode');
const jwt = require('jsonwebtoken');
const otpGenerator = require('otp-generator');
require('dotenv').config();

class ControllerUser {
    async registerUser(req, res) {
        const { fullName, phone, address, email, password, birthDay } = req.body;

        if (!fullName || !phone || !email || !password) {
            throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');
        }

        const findUser = await modelUser.findOne({ where: { email } });
        if (findUser) throw new BadRequestError('Email đã tồn tại');

        const salt = bcrypt.genSaltSync(10);
        const passwordHash = bcrypt.hashSync(password, salt);

        const dataUser = await modelUser.create({
            fullName,
            phone,
            address,
            email,
            password: passwordHash,
            typeLogin: 'email',
            birthDay,
        });

        await createApiKey(dataUser.id);

        const token = await createToken({
            id: dataUser.id,
            isAdmin: dataUser.isAdmin,
            address: dataUser.address,
            phone: dataUser.phone,
        });
        const refreshToken = await createRefreshToken({ id: dataUser.id });

        const isProd = process.env.NODE_ENV === 'production';
        res.cookie('token', token, {
            httpOnly: true,
            secure: isProd,
            sameSite: isProd ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000,
        });

        res.cookie('logged', 1, {
            httpOnly: false,
            secure: isProd,
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        new OK({
            message: 'Đăng ký thành công',
            metadata: { token, refreshToken },
        }).send(res);
    }

    async loginUser(req, res) {
        const { email, password } = req.body;
        if (!email || !password) throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');

        const findUser = await modelUser.findOne({ where: { email } });
        if (!findUser) throw new AuthFailureError('Tài khoản hoặc mật khẩu không chính xác');

        const isPasswordValid = bcrypt.compareSync(password, findUser.password);
        if (!isPasswordValid) throw new AuthFailureError('Tài khoản hoặc mật khẩu không chính xác');

        await createApiKey(findUser.id);
        const token = await createToken({ id: findUser.id, isAdmin: findUser.isAdmin });
        const refreshToken = await createRefreshToken({ id: findUser.id });

        res.cookie('token', token, {
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            maxAge: 24 * 60 * 60 * 1000,
        });

        res.cookie('logged', 1, {
            httpOnly: false,
            secure: true,
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        new OK({
            message: 'Đăng nhập thành công',
            metadata: { token, refreshToken },
        }).send(res);
    }

    async authUser(req, res) {
        const { id } = req.user;
        const findUser = await modelUser.findOne({ where: { id } });
        if (!findUser) throw new AuthFailureError('Tài khoản không tồn tại');

        const auth = CryptoJS.AES.encrypt(JSON.stringify(findUser), process.env.SECRET_CRYPTO).toString();

        new OK({ message: 'success', metadata: auth }).send(res);
    }

    async refreshToken(req, res) {
        const refreshToken = req.cookies.refreshToken;
        const decoded = await verifyToken(refreshToken);

        const user = await modelUser.findOne({ where: { id: decoded.id } });
        const token = await createToken({ id: user.id });

        res.cookie('token', token, {
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            maxAge: 24 * 60 * 60 * 1000,
        });

        res.cookie('logged', 1, {
            httpOnly: false,
            secure: true,
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        new OK({ message: 'Refresh token thành công', metadata: { token } }).send(res);
    }

    async logout(req, res) {
        const { id } = req.user;
        await modelApiKey.destroy({ where: { userId: id } });

        res.clearCookie('token');
        res.clearCookie('refreshToken');
        res.clearCookie('logged');

        new OK({ message: 'Đăng xuất thành công' }).send(res);
    }

    async updateInfoUser(req, res) {
        const { id } = req.user;
        const { fullName, address, phone, birthDay } = req.body;

        const user = await modelUser.findOne({ where: { id } });
        if (!user) throw new BadRequestError('Không tìm thấy tài khoản');

        let image = req.file ? `uploads/avatars/${req.file.filename}` : user.avatar;

        await user.update({ fullName, address, phone, avatar: image, birthDay });

        new OK({ message: 'Cập nhật thông tin tài khoản thành công' }).send(res);
    }

    async loginGoogle(req, res) {
        const { credential } = req.body;
        const dataToken = jwtDecode(credential);
        const user = await modelUser.findOne({ where: { email: dataToken.email } });

        let currentUser = user;

        if (!currentUser) {
            currentUser = await modelUser.create({
                fullName: dataToken.name,
                email: dataToken.email,
                typeLogin: 'google',
            });
            await createApiKey(currentUser.id);
        }

        const token = await createToken({ id: currentUser.id });
        const refreshToken = await createRefreshToken({ id: currentUser.id });

        res.cookie('token', token, {
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            maxAge: 15 * 60 * 1000,
        });

        res.cookie('logged', 1, {
            httpOnly: false,
            secure: true,
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        new OK({
            message: 'Đăng nhập thành công',
            metadata: { token, refreshToken },
        }).send(res);
    }

    async forgotPassword(req, res) {
        try {
            const { email } = req.body;
            if (!email) throw new BadRequestError('Vui lòng nhập email');

            const user = await modelUser.findOne({ where: { email } });
            if (!user) throw new AuthFailureError('Email không tồn tại');

            const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '15m' });

            const otp = otpGenerator.generate(6, {
                digits: true,
                lowerCaseAlphabets: false,
                upperCaseAlphabets: false,
                specialChars: false,
            });

            const hash = await bcrypt.hash(otp, 10);
            await modelOtp.create({ email: user.email, otp: hash });
            await sendMailForgotPassword(email, otp);

            res.setHeader('Set-Cookie', [`tokenResetPassword=${token}; Secure; Max-Age=900; Path=/; SameSite=Strict`])
                .status(200)
                .json({ message: 'Gửi OTP thành công !!!' });
        } catch (error) {
            console.error('Error forgot password:', error);
            return res.status(500).json({ message: 'Có lỗi xảy ra' });
        }
    }
    async resetPassword(req, res) {
        try {
            const token = req.cookies.tokenResetPassword;
            const { otp, newPassword } = req.body;

            if (!token) throw new BadRequestError('Vui lòng gửi yêu cầu quên mật khẩu');

            const decode = jwt.verify(token, process.env.JWT_SECRET);
            if (!decode) throw new AuthFailureError('Mã OTP sai hoặc đã hết hạn, vui lòng lấy OTP mới');

            const findOTP = await modelOtp.findOne({
                where: { email: decode.email },
                order: [['createdAt', 'DESC']],
            });
            if (!findOTP) throw new AuthFailureError('Mã OTP sai hoặc đã hết hạn, vui lòng lấy OTP mới');

            const isMatch = await bcrypt.compare(otp, findOTP.otp);
            if (!isMatch) throw new AuthFailureError('Mã OTP sai hoặc đã hết hạn, vui lòng lấy OTP mới');

            const hashedPassword = await bcrypt.hash(newPassword, 10);
            const findUser = await modelUser.findOne({ where: { email: decode.email } });
            if (!findUser) throw new AuthFailureError('Người dùng không tồn tại');

            findUser.password = hashedPassword;
            await findUser.save();

            await modelOtp.destroy({ where: { email: decode.email } });
            res.clearCookie('tokenResetPassword');

            return res.status(200).json({ message: 'Đặt lại mật khẩu thành công' });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ message: 'Có lỗi xảy ra, vui lòng liên hệ ADMIN !!' });
        }
    }

    // USER CRUD + STATISTICS
    async getUsers(req, res) {
        const users = await modelUser.findAll();
        new OK({ message: 'Lấy danh sách người dùng thành công', metadata: users }).send(res);
    }

    async updateUser(req, res) {
        const { userId, fullName, phone, email, role } = req.body;
        const user = await modelUser.findOne({ where: { id: userId } });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        Object.assign(user, { fullName, phone, email, role });
        await user.save();

        new OK({ message: 'Cập nhật người dùng thành công' }).send(res);
    }

    async changeAvatar(req, res) {
        const { file } = req;
        const { id } = req.user;
        if (!file) throw new BadRequestError('Vui lòng chọn file');

        const user = await modelUser.findOne({ where: { id } });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        user.avatar = `uploads/avatars/${file.filename}`;
        await user.save();

        new OK({
            message: 'Upload thành công',
            metadata: `uploads/avatars/${file.filename}`,
        }).send(res);
    }

    async deleteUser(req, res) {
        const { userId } = req.body;
        const user = await modelUser.findOne({ where: { id: userId } });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        await user.destroy();
        new OK({ message: 'Xóa người dùng thành công' }).send(res);
    }

    async updatePassword(req, res) {
        const { userId, password } = req.body;
        const user = await modelUser.findOne({ where: { id: userId } });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        user.password = bcrypt.hashSync(password, 10);
        await user.save();

        new OK({ message: 'Cập nhật mật khẩu thành công' }).send(res);
    }

    async createUser(req, res) {
        const { fullName, phone, email, password, role } = req.body;
        if (!fullName || !phone || !email || !password) throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');

        const findUser = await modelUser.findOne({ where: { email } });
        if (findUser) throw new BadRequestError('Email đã tồn tại');

        const passwordHash = bcrypt.hashSync(password, 10);
        const dataUser = await modelUser.create({
            fullName,
            phone,
            email,
            password: passwordHash,
            typeLogin: 'email',
            role,
        });

        await dataUser.save();
        new OK({ message: 'Tạo người dùng thành công' }).send(res);
    }

    async getStatistic(req, res) {
        try {
            const { Op } = require('sequelize');
            const modelPayments = require('../models/payments.model');
            const modelProducts = require('../models/products.model');

            // Tổng quan
            const totalCustomers = await modelUser.count();
            const totalOrders = await modelPayments.count();
            const totalRevenue = (await modelPayments.sum('totalPrice', { where: { status: 'success' } })) || 0;
            const totalProducts = await modelProducts.count();

            // Tính tăng trưởng tháng
            const now = new Date();
            const firstDayThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

            const countByMonth = async (model, field = 'createdAt') => ({
                thisMonth: await model.count({ where: { [field]: { [Op.gte]: firstDayThisMonth } } }),
                lastMonth: await model.count({
                    where: { [field]: { [Op.between]: [firstDayLastMonth, lastDayLastMonth] } },
                }),
            });

            const customers = await countByMonth(modelUser);
            const orders = await countByMonth(modelPayments);
            const products = await countByMonth(modelProducts);

            const revenueThisMonth =
                (await modelPayments.sum('totalPrice', {
                    where: { status: 'success', createdAt: { [Op.gte]: firstDayThisMonth } },
                })) || 0;
            const revenueLastMonth =
                (await modelPayments.sum('totalPrice', {
                    where: {
                        status: 'success',
                        createdAt: { [Op.between]: [firstDayLastMonth, lastDayLastMonth] },
                    },
                })) || 0;

            const growth = (current, prev) => (prev === 0 ? 100 : ((current - prev) / prev) * 100);

            // Monthly chart
            const monthlyData = await Promise.all(
                Array.from({ length: 12 }).map(async (_, i) => {
                    const start = new Date(now.getFullYear(), i, 1);
                    const end = new Date(now.getFullYear(), i + 1, 0);
                    const revenue =
                        (await modelPayments.sum('totalPrice', {
                            where: { status: 'success', createdAt: { [Op.between]: [start, end] } },
                        })) || 0;
                    return {
                        month: `T${i + 1}`,
                        revenue: Math.round(revenue / 1_000_000),
                        profit: Math.round((revenue * 0.6) / 1_000_000),
                    };
                }),
            );

            // Top products
            const topProducts = await modelPayments.findAll({
                attributes: ['productId', [connect.fn('SUM', connect.col('quantity')), 'totalQuantity']],
                where: { status: 'success' },
                group: ['productId'],
                order: [[connect.literal('totalQuantity'), 'DESC']],
                limit: 4,
                include: [{ model: modelProducts, as: 'product', attributes: ['nameProduct'], required: true }],
            });

            // Recent orders
            const recentOrders = await modelPayments.findAll({
                attributes: ['id', 'fullName', 'totalPrice', 'status', 'createdAt'],
                order: [['createdAt', 'DESC']],
                limit: 4,
                include: [{ model: modelProducts, as: 'product', attributes: ['nameProduct'], required: true }],
            });

            new OK({
                message: 'Lấy thống kê thành công',
                metadata: {
                    stats: {
                        customers: {
                            count: totalCustomers,
                            growth: +growth(customers.thisMonth, customers.lastMonth).toFixed(2),
                            isPositive: customers.thisMonth >= customers.lastMonth,
                        },
                        orders: {
                            count: totalOrders,
                            growth: +growth(orders.thisMonth, orders.lastMonth).toFixed(2),
                            isPositive: orders.thisMonth >= orders.lastMonth,
                        },
                        revenue: {
                            count: totalRevenue,
                            growth: +growth(revenueThisMonth, revenueLastMonth).toFixed(2),
                            isPositive: revenueThisMonth >= revenueLastMonth,
                        },
                        products: {
                            count: totalProducts,
                            growth: +growth(products.thisMonth, products.lastMonth).toFixed(2),
                            isPositive: products.thisMonth >= products.lastMonth,
                        },
                    },
                    monthlyData,
                    topProducts: topProducts.map((p) => ({
                        name: p.product.nameProduct,
                        value: +p.get('totalQuantity'),
                    })),
                    recentOrders: recentOrders.map((o) => ({
                        id: o.id,
                        customer: o.fullName,
                        product: o.product.nameProduct,
                        amount: o.totalPrice,
                        status:
                            o.status === 'success'
                                ? 'Hoàn thành'
                                : o.status === 'shipping'
                                ? 'Đang giao'
                                : o.status === 'confirm'
                                ? 'Đang xử lý'
                                : 'Chờ xử lý',
                        avatar: o.fullName
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase(),
                    })),
                },
            }).send(res);
        } catch (error) {
            console.error('Error in getStatistic:', error);
            throw new BadRequestError('Có lỗi xảy ra khi lấy thống kê');
        }
    }
}

module.exports = new ControllerUser();
