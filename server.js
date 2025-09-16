const express = require("express");
const fs = require("fs");
const path = require("path");
const session = require("express-session");
const nodemailer = require("nodemailer");
const ejsMate = require("ejs-mate");
const bcrypt = require("bcryptjs");

const app = express();
const PORT = 8080;

// ------------------- EJS Setup ------------------- //
app.engine("ejs", ejsMate);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// ------------------- Middleware ------------------- //
app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: "otpSecretKey",
    resave: false,
    saveUninitialized: true,
  })
);

// ------------------- Nodemailer Setup ------------------- //
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "aniketigade@gmail.com",
    pass: "zppy wgdy sbkx pdtn",
  },
});

transporter.verify((err) => {
  if (err) console.error("❌ SMTP Error:", err);
  else console.log("✅ SMTP ready to send emails");
});

// ------------------- AUTH ROUTES ------------------- //
app.get("/", (req, res) => res.render("login"));
app.get("/register", (req, res) => res.render("register"));
app.get("/forgot", (req, res) => res.render("forgot"));
app.get("/admin", (req, res) => res.render("admin"));

app.get("/Homepage", (req, res) => {
  if (!req.session.user) return res.redirect("/");
  res.render("Homepage.ejs", { user: req.session.user });
});

// ------------------- REGISTER ------------------- //
app.post("/register", (req, res) => {
  const { name, email, password } = req.body;
  const usersFile = path.join(__dirname, "data/users.json");

  let users = [];
  if (fs.existsSync(usersFile)) users = JSON.parse(fs.readFileSync(usersFile, "utf8"));

  if (users.find((u) => u.email === email)) return res.send("Email already registered");

  const hashedPassword = bcrypt.hashSync(password, 10);
  users.push({ id: users.length + 1, name, email, password: hashedPassword });

  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
  res.send("Registration successful!");
});

// ------------------- LOGIN ------------------- //
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  const usersFile = path.join(__dirname, "data/users.json");

  if (!fs.existsSync(usersFile)) return res.send("No users found. Please register first.");

  const users = JSON.parse(fs.readFileSync(usersFile, "utf8"));
  const user = users.find((u) => u.email === email);

  if (!user) return res.send("Email not registered");
  if (!bcrypt.compareSync(password, user.password)) return res.send("Wrong password");

  req.session.user = user;
  res.redirect("/Homepage");
});

// ------------------- LOGOUT ------------------- //
app.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

// ------------------- PASSWORD RESET ------------------- //
app.post("/forgot", (req, res) => {
  const { email } = req.body;
  if (!email) return res.send("Email is required");

  const otp = Math.floor(100000 + Math.random() * 900000);
  req.session.otp = otp;
  req.session.email = email;
  req.session.otpTime = Date.now();
  req.session.otpVerified = false;

  const mailOptions = {
    from: "aniketigade@gmail.com",
    to: email,
    subject: "Quizify - OTP for Password Reset",
    text: `Your OTP is: ${otp}. Valid for 10 minutes.`,
  };

  transporter.sendMail(mailOptions, (err) => {
    if (err) return res.send("Error sending OTP");
    res.send("OTP sent to your email.");
  });
});

app.post("/verify-otp", (req, res) => {
  const { otp } = req.body;
  if (!req.session.otp || !req.session.email) return res.send("No OTP requested");
  if (Date.now() - req.session.otpTime > 10 * 60 * 1000) return res.send("OTP expired");

  if (parseInt(otp) === req.session.otp) {
    req.session.otpVerified = true;
    res.send("OTP verified! Enter your new password below.");
  } else res.send("Invalid OTP");
});

app.post("/reset-password", (req, res) => {
  if (!req.session.otpVerified) return res.send("OTP not verified");

  const { newPassword } = req.body;
  const usersFile = path.join(__dirname, "data/users.json");

  const users = JSON.parse(fs.readFileSync(usersFile, "utf8"));
  const idx = users.findIndex((u) => u.email === req.session.email);
  if (idx === -1) return res.send("User not found");

  users[idx].password = bcrypt.hashSync(newPassword, 10);
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));

  req.session.otp = null;
  req.session.email = null;
  req.session.otpVerified = null;
  req.session.otpTime = null;

  res.send("Password reset successful! You can now login.");
});

// ------------------- ADMIN OTP & USER MANAGEMENT ------------------- //
const ADMIN_EMAIL = "aniketigade@gmail.com";

app.post("/admin-send-otp", (req, res) => {
  const otp = Math.floor(100000 + Math.random() * 900000);
  req.session.adminOtp = otp;
  req.session.adminOtpTime = Date.now();

  transporter.sendMail({
    from: "aniketigade@gmail.com",
    to: ADMIN_EMAIL,
    subject: "Quizify Admin OTP",
    text: `Your admin OTP is: ${otp}. Valid for 10 minutes.`,
  }, (err) => {
    if (err) return res.json({ error: "Error sending OTP to admin" });
    res.json({ message: "OTP sent to admin email" });
  });
});

app.post("/admin-verify-otp", (req, res) => {
  const { otp } = req.body;
  if (!req.session.adminOtp) return res.json({ error: "No OTP requested" });
  if (Date.now() - req.session.adminOtpTime > 10 * 60 * 1000) return res.json({ error: "OTP expired" });

  if (parseInt(otp) === req.session.adminOtp) {
    req.session.adminVerified = true;
    const usersFile = path.join(__dirname, "data/users.json");
    const users = fs.existsSync(usersFile) ? JSON.parse(fs.readFileSync(usersFile, "utf8")) : [];
    res.json({ message: "OTP verified", users });
  } else {
    res.json({ error: "Invalid OTP" });
  }
});

app.post("/admin-add-user", (req, res) => {
  const { name, email, password } = req.body;
  const usersFile = path.join(__dirname, "data/users.json");
  let users = fs.existsSync(usersFile) ? JSON.parse(fs.readFileSync(usersFile, "utf8")) : [];

  if (users.find(u => u.email === email)) return res.json({ error: "Email already exists" });

  const newUser = { id: users.length + 1, name, email, password: bcrypt.hashSync(password, 10) };
  users.push(newUser);
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
  res.json({ user: newUser });
});

app.post("/admin-remove-user", (req, res) => {
  const { id } = req.body;
  const usersFile = path.join(__dirname, "data/users.json");
  let users = fs.existsSync(usersFile) ? JSON.parse(fs.readFileSync(usersFile, "utf8")) : [];

  if (!users.find(u => u.id == id)) return res.json({ error: "User not found" });
  users = users.filter(u => u.id != id);
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
  res.json({ success: true });
});

// ------------------- INDEX ROUTES ------------------- //
[
  "index","index2","index3","index4","index5","index6",
  "index7","index8","index9","index10","index11",
  "index12","index13","index14","index15","index16"
].forEach((route) => {
  app.get(`/${route}`, (req, res) => {
    res.render(`${route}.ejs`, { user: req.session.user || null });
  });
});

// ------------------- JSON ROUTES ------------------- //
[
  "questions","questions2","questions3","questions4",
  "MangmentUnit3","MangmentUnit4","MangmentUnit5",
  "MangmentAllQuestions","ETI-1","ETI-2","ETI-3","ETI-4","ETI-5",
  "ETI-6","S24-ETI-FINAL","ETI-PRV"
].forEach((file) => {
  app.get(`/${file}`, (req, res) => {
    const filePath = path.join(__dirname, "data", `${file}.json`);
    if (!fs.existsSync(filePath)) return res.status(404).send("File not found");

    const questions = JSON.parse(fs.readFileSync(filePath, "utf8")).map((q, i) => ({
      ...q,
      id: i + 1,
    }));
    res.json(questions);
  });
});

// ------------------- CONTACT ROUTES ------------------- //
app.get("/contact", (req, res) => res.render("contact.ejs"));

app.post("/submit-contact", (req, res) => {
  const { name, email, message } = req.body;
  const file = path.join(__dirname, "data/contactMessages.json");

  let messages = [];
  if (fs.existsSync(file)) messages = JSON.parse(fs.readFileSync(file, "utf8"));

  const newMessage = { id: messages.length + 1, name, email, message };
  messages.push(newMessage);

  fs.writeFileSync(file, JSON.stringify(messages, null, 2));
  res.json({ id: newMessage.id });
});

app.get("/get-messages", (req, res) => {
  const file = path.join(__dirname, "data/contactMessages.json");
  if (!fs.existsSync(file)) return res.json([]);
  res.json(JSON.parse(fs.readFileSync(file, "utf8")));
});

// ------------------- MAIN EXAM ROUTES ------------------- //
app.get("/Mainexam", (req, res) => res.render("Mainexam.ejs"));

app.get("/fetch-questions", (req, res) => {
  const quizName = req.query.quizName;
  const map = {
    "Management": "questions.json",
    "Emerging Trends in Computer & IT": "questions2.json",
    "Environmental Studies": "questions3.json",
    "ETI IMP": "questions4.json",
    "Mangment Unit 3": "MangmentUnit3.json",
    "Mangment Unit 4": "MangmentUnit4.json",
    "Mangment Unit 5":"MangmentUnit5.json",
    "Mangment IMP":"MangmentAllQuestions.json",
    "ETI-Chapter-1":"ETI-1.json",
    "ETI-Chapter-2":"ETI-2.json",
    "ETI-Chapter-3":"ETI-3.json",
    "ETI-Chapter-4":"ETI-4.json",
    "ETI-Chapter-5":"ETI-5.json",
    "ETI-Chapter-6":"ETI-6.json",
    "SUMMER 24 ETI-FINAL":"S24-ETI-FINAL.json",
    "ETI PREVIOUS YEARS":"ETI-PRV.json"
  };

  const fileName = map[quizName];
  if (!fileName) return res.status(400).json({ error: "Invalid quiz selected" });

  const filePath = path.join(__dirname, "data", fileName);
  const questions = JSON.parse(fs.readFileSync(filePath, "utf8")).map((q, i) => ({
    ...q,
    id: i + 1
  }));

  res.json(questions.sort(() => 0.5 - Math.random()).slice(0, 70));
});

// ------------------- DEFAULT ROUTE ------------------- //
app.get("*", (req, res) => res.redirect("/"));

// ------------------- START SERVER ------------------- //
app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
