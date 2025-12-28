const { AuthFailureError } = require('../core/error.response');
const { verifyToken } = require('../services/tokenServices');
const modelUser = require('../models/users.model');

// Helper bắt lỗi async, tránh crash server
const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

// ✅ Middleware kiểm tra user đăng nhập
const authUser = asyncHandler(async (req, res, next) => {
    const token = req.cookies?.token;

    if (!token) {
        return res.status(401).json({ success: false, message: 'Token không tồn tại' });
    }

    try {
        const decoded = await verifyToken(token);
        req.user = decoded;
        next();
    } catch (err) {
        console.error('Verify token lỗi:', err.message);
        return res.status(401).json({ success: false, message: 'Token không hợp lệ hoặc hết hạn' });
    }
});

// ✅ Middleware kiểm tra quyền admin
const authAdmin = asyncHandler(async (req, res, next) => {
    const token = req.cookies?.token;

    if (!token) {
        return res.status(401).json({ success: false, message: 'Token không tồn tại' });
    }

    try {
        const decoded = await verifyToken(token);
        const { id } = decoded;
        const user = await modelUser.findOne({ where: { id } });

        if (!user || user.isAdmin === '0') {
            return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập' });
        }

        req.user = decoded;
        next();
    } catch (err) {
        console.error('Verify admin token lỗi:', err.message);
        return res.status(401).json({ success: false, message: 'Token không hợp lệ hoặc hết hạn' });
    }
});

module.exports = {
    asyncHandler,
    authUser,
    authAdmin,
};
