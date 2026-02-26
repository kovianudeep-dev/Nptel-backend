import express from "express";
import nodemailer from "nodemailer";
import Student from "../models/Student.js";
import Course from "../models/Course.js";

const router = express.Router();

router.post("/send-error-mails", async (req, res) => {
  try {
    const students = await Student.find().lean();
    const courses = await Course.find().lean();

    if (!students.length) return res.status(404).json({ message: "No students in database" });

    const courseMap = new Map();
    courses.forEach(course => {
      const rawId = course["Current course ID"] || course.courseId || "";
      const cleanId = rawId.toString().toLowerCase().replace(/[\s\-_]/g, "");
      if (cleanId) courseMap.set(cleanId, course);
    });

    const departmentData = {};
    const hodEmails = {
      "CSE": "heheee123790@gmail.com",
      "ECE": "n200078@rguktn.ac.in",
      "MECH": "mechhod@gmail.com",
      "CHEMICAL": "n200047@rguktn.ac.in"
    };

    // Grouping logic
    students.forEach(student => {
      // FIX: Ensure we handle any casing from the CSV
      const dept = (student.department || student["Department"] || "UNKNOWN").trim().toUpperCase();
      
      if (!departmentData[dept]) {
        departmentData[dept] = { summary: { total: 0 }, errors: [] };
      }

      const email = (student.email || "").trim().toLowerCase();
      const studentId = (student.studentId || "").trim().toUpperCase();
      const studentCodeRaw = student.finalCode || student.courseCode || "";
      const cleanStudentCode = studentCodeRaw.toString().toLowerCase().replace(/[\s\-_]/g, "");

      let errors = [];
      // (Validation logic here - same as previous version)
      // ... check matchedCourse ...
      const matchedCourse = courseMap.get(cleanStudentCode);
      if(!matchedCourse) errors.push("Invalid Course");

      if (errors.length > 0) {
        departmentData[dept].errors.push({
          name: student.name || student["Student Name"] || "N/A",
          studentId,
          finalCode: studentCodeRaw,
          issue: errors.join(", ")
        });
      }
    });

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });

    const results = [];
    for (const dept in departmentData) {
      const hodEmail = hodEmails[dept];
      const deptObj = departmentData[dept];

      if (!hodEmail) {
        console.log(`⚠️ Skipping ${dept}: No HOD email mapped.`);
        continue;
      }

      if (deptObj.errors.length === 0) {
        console.log(`✅ Skipping ${dept}: No errors found.`);
        continue;
      }

      let csvContent = "\ufeffName,Student ID,Course,Issue\n";
      deptObj.errors.forEach(e => {
        csvContent += `"${e.name}","${e.studentId}","${e.finalCode}","${e.issue}"\n`;
      });

      await transporter.sendMail({
        from: `"NPTEL Portal" <${process.env.EMAIL_USER}>`,
        to: hodEmail,
        subject: `NPTEL Error Report: ${dept}`,
        text: `Attached is the list of ${deptObj.errors.length} students with errors.`,
        attachments: [{ filename: `${dept}_Errors.csv`, content: csvContent }]
      });
      
      console.log(`📧 Email sent to ${dept} HOD: ${hodEmail}`);
      results.push(dept);
    }

    res.json({ success: true, sentTo: results });
  } catch (error) {
    console.error("❌ MAILER ERROR:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;