import express from "express";
import Student from "../models/Student.js";
import Course from "../models/Course.js";

const router = express.Router();
let cachedResult = null;

/* ================= RUN ANALYSIS ================= */
router.post("/run-analysis", async (req, res) => {
  try {
    // .lean() allows us to treat documents as plain JS objects for easy spread/destructuring
    const students = await Student.find().lean();
    const courses = await Course.find().lean();

    const result = {
      counts: {
        emailIssues: 0,
        emailMismatch: 0,
        idIssues: 0,
        personalEmail: 0,
        invalidCourses: 0,
        courseValidation: 0,
        durationCheck: 0,
      },
      data: {
        emailIssues: [],
        emailMismatch: [],
        idIssues: [],
        personalEmail: [],
        invalidCourses: [],
        courseValidation: [],
        durationCheck: [],
      }
    };

    // Helper function to handle symbol inconsistencies
    // This turns "noc26-ce74" and "noc26_ce74" both into "noc26ce74"
    const normalize = (code) => (code || "").trim().toLowerCase().replace(/[-_]/g, "");

    students.forEach(student => {
      // 1. DATA CLEANING: Capture all fields from the original file while removing DB metadata
      const { _id, __v, createdAt, updatedAt, ...allData } = student;

      // 2. PREPARE STRINGS FOR VALIDATION
      const email = (allData.email || "").trim().toLowerCase();
      const id = (allData.studentId || "").trim().toUpperCase();
      const finalCode = (allData.finalCode || "").trim().toLowerCase();

      const emailRegex = /^n\d{6}@rguktn\.ac\.in$/i;
      const idRegex = /^N\d{6}$/i;

      /* ================= ID ISSUES ================= */
      if (!id || !idRegex.test(id)) {
        result.counts.idIssues++;
        result.data.idIssues.push(allData);
      }

      /* ================= EMAIL & PERSONAL EMAIL CHECKS ================= */
      const domain = email.split("@")[1] || "";
      if (domain && !domain.startsWith("rguktn.ac")) {
        result.counts.personalEmail++;
        result.data.personalEmail.push(allData);
      } else {
        if (!emailRegex.test(email)) {
          result.counts.emailIssues++;
          result.data.emailIssues.push(allData);
        }

        /* ================= EMAIL MISMATCH ================= */
        if (emailRegex.test(email) && idRegex.test(id)) {
          const emailNumber = email.substring(1, 7);
          const idNumber = id.substring(1, 7);
          if (emailNumber !== idNumber) {
            result.counts.emailMismatch++;
            result.data.emailMismatch.push(allData);
          }
        }
      }

      /* ================= INVALID COURSE FORMAT ================= */
      // Basic check to see if the code follows NPTEL naming convention
      if (!finalCode.startsWith("noc")) {
        result.counts.invalidCourses++;
        result.data.invalidCourses.push(allData);
      }

      /* ================= COURSE VALIDATION (Symbol-Agnostic Check) ================= */
      const studentCodeClean = normalize(finalCode);

      const matchedCourse = courses.find(course => {
        const dbCodeClean = normalize(course.courseId);
        return studentCodeClean === dbCodeClean;
      });

      if (!matchedCourse) {
        // ERROR: No course found even after ignoring dashes and underscores
        result.counts.courseValidation++;
        result.data.courseValidation.push(allData);
      } else {
        /* ================= DURATION CHECK ================= */
        const duration = (matchedCourse.duration || "").toLowerCase();
        if (!duration.includes("12")) {
          result.counts.durationCheck++;
          result.data.durationCheck.push(allData);
        }
      }
    });

    cachedResult = result;
    res.status(200).json({ success: true });

  } catch (error) {
    console.error("Analysis error:", error);
    res.status(500).json({ success: false, message: "Analysis failed" });
  }
});

/* ================= FETCH RESULT ================= */
router.get("/student-errors", (req, res) => {
  if (!cachedResult) return res.json({ counts: {}, data: {} });
  res.json(cachedResult);
});

export default router;