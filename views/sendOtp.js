const express = require("express");
const session = require("express-session");
const bodyParser = require("body-parser");
const nodemailer = require("nodemailer");
const app = express();

app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.json());

// Setup session
app.use(session({
    secret: "otpSecretKey",
    resave: false,
    saveUninitialized: true
}));

// Nodemailer transporter (Gmail)
const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: "aniketigade@gmail.com",
        pass: "YOUR_GMAIL_APP_PASSWORD" // use Gmail App Password
    }
});

// Route to send OTP
app.post("/send-otp", async (req, res) => {
    const { name, roll, enroll, branch, email } = req.body;

    if (!email) {
        return res.status(400).json({ error: "Email is required" });
    }

    // Store user data in session
    req.session.name = name;
    req.session.roll = roll;
    req.session.enroll = enroll;
    req.session.branch = branch;
    req.session.email = email;

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000);
    req.session.otp = otp;
    req.session.otpExpiry = Date.now() + 60 * 1000; // 1 minute expiry

    // Email options
    const mailOptions = {
        from: "aniketigade@gmail.com",
        to: email,
        subject: "Your OTP Code",
        html: `<p>Your OTP is <b>${otp}</b>. It is valid for 1 minute.</p>`
    };

    try {
        await transporter.sendMail(mailOptions);
        res.json({ success: true, message: `✅ OTP Sent Successfully to ${email}` });
    } catch (err) {
        res.status(500).json({ success: false, message: `❌ OTP sending failed: ${err.message}` });
    }
});

// Route to verify OTP
app.post("/verify-otp", (req, res) => {
    const { otp } = req.body;

    if (!req.session.otp) {
        return res.status(400).json({ success: false, message: "❌ No OTP generated" });
    }

    if (Date.now() > req.session.otpExpiry) {
        req.session.otp = null;
        return res.status(400).json({ success: false, message: "❌ OTP expired" });
    }

    if (parseInt(otp) !== req.session.otp) {
        return res.status(400).json({ success: false, message: "❌ Invalid OTP" });
    }

    req.session.otp = null; // Clear OTP after successful verification
    res.json({ success: true, message: "✅ OTP verified successfully!" });
});

// Start server
app.listen(8080, () => {
    console.log("✅ Server running on port 8080");
});
