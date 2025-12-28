const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const modelApiKey = require('../models/apiKey.model');
const { AuthFailureError } = require('../core/error.response');
const { jwtDecode } = require('jwt-decode');
require('dotenv').config();

const createApiKey = async (userId) => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const privateKeyString = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicKeyString = publicKey.export({ type: 'spki', format: 'pem' });
    const newApiKey = new modelApiKey({ userId, publicKey: publicKeyString, privateKey: privateKeyString });
    return await newApiKey.save();
};

const createToken = async (payload) => {
    let findApiKey = await modelApiKey.findOne({
        where: { userId: payload.id },
        order: [['createdAt', 'DESC']],
    });
    if (!findApiKey) {
        findApiKey = await createApiKey(payload.id);
    }
    if (!findApiKey?.privateKey) throw new Error('Private key not found for user');

    return jwt.sign(payload, findApiKey.privateKey, {
        algorithm: 'RS256',
        expiresIn: '1d',
    });
};

const createRefreshToken = async (payload) => {
    let findApiKey = await modelApiKey.findOne({
        where: { userId: payload.id },
        order: [['createdAt', 'DESC']],
    });
    if (!findApiKey) {
        findApiKey = await createApiKey(payload.id);
    }
    if (!findApiKey?.privateKey) throw new Error('Private key not found for user');
    return jwt.sign(payload, findApiKey.privateKey, {
        algorithm: 'RS256',
        expiresIn: '7d',
    });
};

const verifyToken = async (token) => {
    try {
        const { id } = jwtDecode(token);
        const findApiKey = await modelApiKey.findOne({
            where: { userId: id },
            order: [['createdAt', 'DESC']],
        });
        if (!findApiKey) throw new AuthFailureError('Vui lòng đăng nhập lại');
        return jwt.verify(token, findApiKey.publicKey, {
            algorithms: ['RS256'],
        });
    } catch {
        throw new AuthFailureError('Vui lòng đăng nhập lại');
    }
};

module.exports = {
    createApiKey,
    createToken,
    createRefreshToken,
    verifyToken,
};
