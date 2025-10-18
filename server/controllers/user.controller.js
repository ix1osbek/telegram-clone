const BaseError = require('../errors/base.error');
const { CONST } = require('../lib/constants');
const messageModel = require('../models/message.model');
const userModel = require('../models/user.model');
const mailService = require('../service/mail.service');

class UserController {
    // ===================== CONTACTS =====================
    async getContacts(req, res, next) {
        try {
            const userId = req.user._id;
            const user = await userModel.findById(userId).populate('contacts');
            if (!user) throw BaseError.NotFound('User not found');

            const contacts = await Promise.all(
                user.contacts.map(async contact => {
                    const lastMessage = await messageModel
                        .findOne({
                            $or: [
                                { sender: userId, receiver: contact._id },
                                { sender: contact._id, receiver: userId },
                            ],
                        })
                        .sort({ createdAt: -1 })
                        .populate(['sender', 'receiver']);
                    return { ...contact.toObject(), lastMessage };
                })
            );

            res.json({ success: true, data: contacts });
        } catch (err) {
            next(err);
        }
    }

    async createContact(req, res, next) {
        try {
            const { email } = req.body;
            const userId = req.user._id;

            const [user, contact] = await Promise.all([
                userModel.findById(userId),
                userModel.findOne({ email }),
            ]);

            if (!contact) throw BaseError.BadRequest('User with this email does not exist');
            if (user.email === email) throw BaseError.BadRequest('You cannot add yourself');
            if (user.contacts.includes(contact._id))
                throw BaseError.BadRequest('Contact already exists');

            await Promise.all([
                userModel.findByIdAndUpdate(userId, { $push: { contacts: contact._id } }),
                userModel.findByIdAndUpdate(contact._id, { $push: { contacts: userId } }),
            ]);

            res.status(201).json({ success: true, message: 'Contact added successfully', data: contact });
        } catch (err) {
            next(err);
        }
    }

    // ===================== MESSAGES =====================
    async getMessages(req, res, next) {
        try {
            const userId = req.user._id;
            const { contactId } = req.params;

            const messages = await messageModel
                .find({
                    $or: [
                        { sender: userId, receiver: contactId },
                        { sender: contactId, receiver: userId },
                    ],
                })
                .populate([{ path: 'sender', select: 'email' }, { path: 'receiver', select: 'email' }]);

            await messageModel.updateMany(
                { sender: contactId, receiver: userId, status: CONST.SENT },
                { status: CONST.READ }
            );

            res.json({ success: true, data: messages });
        } catch (err) {
            next(err);
        }
    }

    async createMessage(req, res, next) {
        try {
            const senderId = req.user._id;
            const created = await messageModel.create({ ...req.body, sender: senderId });
            const newMessage = await messageModel
                .findById(created._id)
                .populate(['sender', 'receiver']);

            const [sender, receiver] = await Promise.all([
                userModel.findById(created.sender),
                userModel.findById(created.receiver),
            ]);

            res.status(201).json({ success: true, data: { newMessage, sender, receiver } });
        } catch (err) {
            next(err);
        }
    }

    async updateMessage(req, res, next) {
        try {
            const { messageId } = req.params;
            const { text } = req.body;
            const updated = await messageModel.findByIdAndUpdate(messageId, { text }, { new: true });
            res.json({ success: true, data: updated });
        } catch (err) {
            next(err);
        }
    }

    async deleteMessage(req, res, next) {
        try {
            const { messageId } = req.params;
            const deleted = await messageModel.findByIdAndDelete(messageId);
            res.json({ success: true, data: deleted });
        } catch (err) {
            next(err);
        }
    }

    async messageRead(req, res, next) {
        try {
            const { messages } = req.body;
            const updates = await Promise.all(
                messages.map(m =>
                    messageModel.findByIdAndUpdate(m._id, { status: CONST.READ }, { new: true })
                )
            );
            res.json({ success: true, data: updates });
        } catch (err) {
            next(err);
        }
    }

    async createReaction(req, res, next) {
        try {
            const { messageId, reaction } = req.body;
            const updated = await messageModel.findByIdAndUpdate(messageId, { reaction }, { new: true });
            res.status(201).json({ success: true, data: updated });
        } catch (err) {
            next(err);
        }
    }

    // ===================== USER ACTIONS =====================
    async sendOtp(req, res, next) {
        try {
            const { email } = req.body;
            if (await userModel.findOne({ email }))
                throw BaseError.BadRequest('User with this email already exists');

            await mailService.sendOtp(email);
            res.json({ success: true, message: 'OTP sent', data: { email } });
        } catch (err) {
            next(err);
        }
    }

    async updateEmail(req, res, next) {
        try {
            const { email, otp } = req.body;
            const verified = await mailService.verifyOtp(email, otp);
            if (!verified) throw BaseError.BadRequest('Invalid or expired OTP');

            const updated = await userModel.findByIdAndUpdate(
                req.user._id,
                { email },
                { new: true }
            );
            res.json({ success: true, message: 'Email updated', data: updated });
        } catch (err) {
            next(err);
        }
    }

    async updateProfile(req, res, next) {
        try {
            await userModel.findByIdAndUpdate(req.user._id, req.body);
            res.json({ success: true, message: 'Profile updated successfully' });
        } catch (err) {
            next(err);
        }
    }

    async deleteUser(req, res, next) {
        try {
            await userModel.findByIdAndDelete(req.user._id);
            res.json({ success: true, message: 'User deleted successfully' });
        } catch (err) {
            next(err);
        }
    }
}

module.exports = new UserController();
