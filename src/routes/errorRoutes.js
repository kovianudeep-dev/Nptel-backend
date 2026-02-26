import express from "express";
import Student from "../models/Student.js";
import Course from "../models/Course.js";

const router = express.Router();

router.get("/student-errors", async (req, res) => {
  try {
    const students = await Student.find().lean();
    const courses = await Course.find().lean();

    /**
     * 1. CREATE NORMALIZED LOOKUP MAP
     * We strip spaces, dashes, and underscores so "noc26_ee13" becomes "noc26ee13"
     */
    const courseMap = new Map();
    courses.forEach(course => {
      // Use brackets for "Current course ID" because Compass imports headers with spaces
      const rawId = course["Current course ID"] || course.courseId || "";
      if (rawId) {
        const cleanId = rawId.toString().toLowerCase().replace(/[\s\-_]/g, "");
        courseMap.set(cleanId, course);
      }
    });

    const emailIssues = [];
    const emailMismatch = [];
    const idIssues = [];
    const personalEmail = [];
    const invalidCourses = [];
    const courseValidation = [];
    const durationCheck = [];

    students.forEach((student) => {
      const email = student.email ?? "";
      const studentId = student.studentId ?? "";
      
      // Use finalCode from the student table
      const studentCodeRaw = student.finalCode || student.courseCode || "";

      const emailLower = email.trim().toLowerCase();
      const idUpper = studentId.trim().toUpperCase();

      /**
       * 2. NORMALIZE STUDENT CODE
       * Turn "noc26-ee13" into "noc26ee13" to match the Map keys
       */
      const cleanStudentCode = studentCodeRaw.toString().toLowerCase().replace(/[\s\-_]/g, "");

      const emailRegex = /^n\d{6}@rguktn\.ac\.in$/i;
      const idRegex = /^N\d{6}$/i;

      /* ================= EMAIL & ID CHECKS ================= */
      const domain = emailLower.split("@")[1] || "";
      if (domain && !domain.startsWith("rguktn.ac")) {
        personalEmail.push(student);
      } else {
        if (!emailRegex.test(emailLower)) emailIssues.push(student);
        if (emailRegex.test(emailLower) && idRegex.test(idUpper)) {
          const emailNumber = emailLower.substring(1, 7);
          const idNumber = idUpper.substring(1, 7);
          if (emailNumber !== idNumber) emailMismatch.push(student);
        }
      }

      if (!idRegex.test(idUpper)) idIssues.push(student);

      /* ================= INVALID FORMAT CHECK ================= */
      if (!cleanStudentCode.startsWith("noc")) {
        invalidCourses.push(student);
      }

      /* ================= COURSE VALIDATION (THE FIX) ================= */
      // Check if the cleaned student code exists in our cleaned database map
      if (!cleanStudentCode || !courseMap.has(cleanStudentCode)) {
        courseValidation.push(student);
      } else {
        /* ================= DURATION CHECK ================= */
        const courseData = courseMap.get(cleanStudentCode);
        // Look for "Duration" (Compass header) or "duration" (Model field)
        const duration = (courseData.Duration || courseData.duration || "").toString().toLowerCase();

        if (!duration.includes("12")) {
          durationCheck.push(student);
        }
      }
    });

    return res.status(200).json({
      counts: {
        emailIssues: emailIssues.length,
        emailMismatch: emailMismatch.length,
        idIssues: idIssues.length,
        personalEmail: personalEmail.length,
        invalidCourses: invalidCourses.length,
        courseValidation: courseValidation.length,
        durationCheck: durationCheck.length,
      },
      data: {
        emailIssues,
        emailMismatch,
        idIssues,
        personalEmail,
        invalidCourses,
        courseValidation,
        durationCheck,
      },
    });

  } catch (error) {
    console.error("Analysis Error:", error);
    return res.status(500).json({
      success: false,
      message: "Error processing analysis"
    });
  }
});

export default router;