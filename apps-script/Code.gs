const CONFIG = {
  spreadsheetId: "1iAl1YgpKqPNnx7SJPAQTncOkquVUmT_RnO3HT_SpgBI",
  googleClientId: "4790857483-dfsu661skbet2drpfhlpb6hgihvndfhg.apps.googleusercontent.com",
  sheetName: "1449Working",
  departmentSheetName: "Dept_Allocation",
  teacherProfileSheetName: "Teacher_Profile",
  departmentPeriodsSheetName: "Department_Periods",
  photoFolderId: "1stZ952fMp9RD1YjlV4YYv6BCSb6CSXBB",
  allowedEmails: [
    "fakhruddin.burhanpurwala@jameasaifiyah.edu",
    "mustafa.nasir@jameasaifiyah.edu",
    "ammar.talib@jameasaifiyah.edu",
    "mustafa.h@jameasaifiyah.edu"
  ]
};

function doGet(e) {
  return handleRequest_(e && e.parameter ? e.parameter : {}, "GET");
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return json_({ error: "Invalid JSON request body." }, 400);
  }
  return handleRequest_(body, "POST");
}

function handleRequest_(request, method) {
  const auth = authenticate_(request.token);
  if (!auth.ok) return json_({ error: auth.error }, 401);

  try {
    const action = request.action || "data";
    if (method === "GET" && action === "me") {
      return json_({ email: auth.email });
    }
    if (method === "GET" && action === "data") {
      return json_(getAllData_());
    }
    if (method === "GET" && action === "photos") {
      return json_(getTeacherPhotos_());
    }
    if (method === "GET" && action === "departments") {
      return json_(getDepartmentData_());
    }
    if (method === "POST" && action === "sync") {
      return json_(syncRow_(request.rowNumber, request.newIts, request.newName, request.expect));
    }
    if (method === "POST" && action === "department-sync") {
      return json_(syncTeacherDepartments_(request.its, request.assignments));
    }
    if (method === "POST" && action === "daera-sync") {
      return json_(syncTeacherDaera_(request.its, request.rowNumbers, request.daera));
    }
    if (method === "POST" && action === "musaid-sync") {
      return json_(syncMusaid_(request.rowNumbers, request.musaid, request.expect));
    }
    return json_({ error: "Unsupported action." }, 400);
  } catch (err) {
    console.error(err.stack || err.message);
    return json_({ error: err.message || "Backend request failed." }, 500);
  }
}

function authenticate_(token) {
  if (!token) return { ok: false, error: "Missing Google sign-in token." };
  const response = UrlFetchApp.fetch(
    "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token),
    { muteHttpExceptions: true }
  );
  if (response.getResponseCode() !== 200) {
    return { ok: false, error: "Invalid Google sign-in token." };
  }
  const payload = JSON.parse(response.getContentText());
  const email = String(payload.email || "").toLowerCase().trim();
  if (payload.aud !== CONFIG.googleClientId ||
      !payload.email_verified || CONFIG.allowedEmails.indexOf(email) === -1) {
    return { ok: false, error: "This Google account is not authorised." };
  }
  return { ok: true, email: email };
}

function getAllData_() {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) {
    return {
      rows: [],
      headers: values[0] || [],
      historyHeader: "1448 Tafweed",
      profileRows: getTeacherProfileData_(),
      departmentPeriodRows: getDepartmentPeriodData_()
    };
  }

  const headers = values[0].map(function (h) { return String(h || "").trim(); });
  const index = buildColIdx_(headers);
  const historyHeader = findHeader_(headers, [
    "1448Tafweed", "1448 Tafweed", "1448_Tafweed", "Tafweed1448"
  ]) || "1448 Tafweed";
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (!row.some(function (cell) { return cell !== ""; })) continue;
    const subject = String(getCol_(index, row, ["Subject", "subject"])).trim();
    const cls = String(getCol_(index, row, ["Class", "class"])).trim();
    const section = String(getCol_(index, row, ["Section", "section"])).trim();
    const gender = String(getCol_(index, row, ["Gender", "gender"])).trim();
    const its = String(getCol_(index, row, ["ITS", "its"])).trim();
    const name = String(getCol_(index, row, ["Name", "name"])).trim();
    const historyAssignment = String(getCol_(index, row, [
      "1448Tafweed", "1448 Tafweed", "1448_Tafweed", "Tafweed1448"
    ])).trim();
    const bookName = String(getCol_(index, row, ["BookName", "bookname"])).trim();
    rows.push({
      rowNumber: r + 1, class: cls, section: section, gender: gender,
      shorthand: cls + section + gender, subject: subject,
      bookName: bookName,
      bookNameAr: findArabicBook_(headers, row, index),
      weekly: Number(getCol_(index, row, ["Weekly", "weekly"])) || 0,
      its: its, teacherKey: its || (name ? "NAME:" + name : ""), name: name,
      periods1448: historyAssignment,
      history1448: historyAssignment,
      isRepeatAssignment: matchesTeacherHistory_(name, its, historyAssignment),
      essayEligible: isEssayEligible_(bookName, cls),
      totalPeriod1449: Number(getCol_(index, row, ["Total_period_1449"])) || 0,
      teacherGender: String(getCol_(index, row, ["TeacherGender", "teacherGender"])).trim(),
      musaid: String(getCol_(index, row, ["Musaid", "musaid"])).trim(),
      ustadDaera: String(getCol_(index, row, [
        "Ustad_Daera", "USTAD_DAERA", "ustad_daera", "ustadDaera",
        "Ustad Daera", "Daera", "Daerat", "Daerat_Name", "Daerat Name"
      ])).trim()
    });
  }
  const profileRows = getTeacherProfileData_();
  return {
    rows: applyProfileOverrides_(rows, profileRows),
    headers: headers,
    historyHeader: historyHeader,
    profileRows: profileRows,
    departmentPeriodRows: getDepartmentPeriodData_()
  };
}

// Gender and Daera come from Teacher_Profile when it has a value; 1449Working values are only a fallback
function applyProfileOverrides_(rows, profileRows) {
  const byIts = {};
  profileRows.forEach(function (p) { byIts[normaliseIts_(p.its)] = p; });
  rows.forEach(function (row) {
    const p = byIts[normaliseIts_(row.its)];
    if (!p) return;
    if (p.gender) row.teacherGender = p.gender;
    if (p.daera) row.ustadDaera = p.daera;
  });
  return rows;
}

function getTeacherProfileData_() {
  const sheet = getOptionalNamedSheet_(CONFIG.teacherProfileSheetName);
  if (!sheet) return [];

  const values = sheet.getDataRange().getDisplayValues();
  if (!values.length) return [];
  const headers = values[0].map(function (header) { return String(header || "").trim(); });
  const index = buildColIdx_(headers);
  const itsCol = findColumnIndex_(index, [
    "ITS", "Teacher ITS", "ITS Number", "ITS No", "ITS_No", "ITS ID", "ITS_ID",
    "ITSID", "ItsID", "TeacherITS"
  ]);
  if (itsCol === -1) throw new Error("Teacher_Profile is missing an ITS column.");

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (!row.some(function (cell) { return cell !== ""; })) continue;
    const its = String(row[itsCol] || "").trim();
    if (!its) throw new Error("Teacher_Profile row " + (r + 1) + " is missing ITS.");
    rows.push({
      its: its,
      name: String(getCol_(index, row, [
        "NameAR", "Name AR", "Name_AR"
      ])).trim(),
      sequenceNo: String(getCol_(index, row, ["SequenceNo", "Sequence No", "Sequence"])).trim(),
      hifzCertificate: String(getCol_(index, row, [
        "HifzCertificate", "Hifz Certificate", "CertificateHifz"
      ])).trim(),
      takhassus: String(getCol_(index, row, ["Takhassus"])).trim(),
      idara: String(getCol_(index, row, ["Idara", "Idarah"])).trim(),
      serviceDuration: String(getCol_(index, row, [
        "ServiceDuration", "Service Duration", "DurationOfService"
      ])).trim(),
      yearOfCompletion: String(getCol_(index, row, [
        "YearOfCompletion", "Year Of Completion"
      ])).trim(),
      universitySanad: String(getCol_(index, row, [
        "UniversitySanad", "University Sanad"
      ])).trim(),
      category: String(getCol_(index, row, ["Category"])).trim(),
      gender: String(getCol_(index, row, [
        "Gender", "TeacherGender", "Teacher Gender"
      ])).trim(),
      daera: String(getCol_(index, row, [
        "Daera", "Daerat", "Ustad_Daera", "Ustad Daera", "Daerat_Name", "Daerat Name"
      ])).trim(),
      appointmentYear: String(getCol_(index, row, [
        "AppointmentYear", "Appointment Year"
      ])).trim()
    });
  }
  return rows;
}

function getDepartmentPeriodData_() {
  const sheet = getOptionalNamedSheet_(CONFIG.departmentPeriodsSheetName);
  if (!sheet) return [];

  const values = sheet.getDataRange().getDisplayValues();
  if (!values.length) return [];
  const headers = values[0].map(function (header) { return String(header || "").trim(); });
  const index = buildColIdx_(headers);
  const itsCol = findColumnIndex_(index, [
    "TeacherITS", "Teacher ITS", "ITS", "ITS Number", "ITS No", "ITS_ID"
  ]);
  const subjectCol = findColumnIndex_(index, ["Subject"]);
  const bookNameCol = findColumnIndex_(index, ["BookName", "Book Name"]);
  const classNameCol = findColumnIndex_(index, ["ClassName", "Class Name", "Class"]);
  const weeklyCol = findColumnIndex_(index, [
    "WeeklyPeriods", "Weekly Periods", "Weekly", "PeriodsWeekly"
  ]);
  if (itsCol === -1) throw new Error("Department_Periods is missing a TeacherITS column.");
  if (subjectCol === -1) throw new Error("Department_Periods is missing a Subject column.");
  if (bookNameCol === -1) throw new Error("Department_Periods is missing a BookName column.");
  if (weeklyCol === -1) throw new Error("Department_Periods is missing a WeeklyPeriods column.");

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (!row.some(function (cell) { return cell !== ""; })) continue;
    const its = String(row[itsCol] || "").trim();
    if (!its) throw new Error("Department_Periods row " + (r + 1) + " is missing TeacherITS.");
    const weeklyValue = String(row[weeklyCol] || "").trim();
    const weekly = Number(weeklyValue);
    if (!weeklyValue || !Number.isFinite(weekly) || weekly < 0) {
      throw new Error("Department_Periods row " + (r + 1) + " has invalid WeeklyPeriods.");
    }
    rows.push({
      its: its,
      subject: String(row[subjectCol] || "").trim(),
      bookName: String(row[bookNameCol] || "").trim(),
      className: classNameCol === -1 ? "" : String(row[classNameCol] || "").trim(),
      weekly: weekly
    });
  }
  return rows;
}

function getDepartmentData_() {
  const sheet = getNamedSheet_(CONFIG.departmentSheetName);
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return { rows: [], headers: values[0] || [] };

  const headers = values[0].map(function (header) { return String(header || "").trim(); });
  const index = buildColIdx_(headers);
  const itsCol = findColumnIndex_(index, [
    "ITS", "Teacher ITS", "ITS Number", "ITS No", "ITS_No", "ITS ID", "ITS_ID",
    "ITSID", "ItsID", "TeacherITS"
  ]);
  if (itsCol === -1) throw new Error("Dept_Allocation is missing an ITS column.");

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const its = String(row[itsCol] || "").trim();
    if (!its) continue;
    rows.push({
      rowNumber: r + 1,
      its: its,
      department: String(getCol_(index, row, [
        "department", "department_en", "department english", "DepartmentName", "Department Name"
      ])).trim(),
      departmentAr: String(getCol_(index, row, [
        "department_ar", "department ar", "arabic department", "DepartmentNameAR",
        "Department Name AR", "DepartmentName_Ar"
      ])).trim(),
      designation: String(getCol_(index, row, ["designation", "designations", "Designation"])).trim(),
      responsibility: String(getCol_(index, row, ["responsibility", "responsibilities"])).trim(),
      deptResponsibilitiesMaster: String(getCol_(index, row, [
        "dept_responsibilities_Master", "dept responsibilities master",
        "dept_responsibilities_Master field details", "dept_responsibilities_master",
        "Department Responsibilities Master", "Responsibilities Master"
      ])).trim()
    });
  }
  return { rows: rows, headers: headers };
}

function syncTeacherDepartments_(its, assignments) {
  const teacherIts = String(its || "").trim();
  if (!teacherIts) throw new Error("Teacher ITS is required.");
  if (!Array.isArray(assignments)) throw new Error("Department assignments must be a list.");

  const sheet = getNamedSheet_(CONFIG.departmentSheetName);
  const lastColumn = sheet.getLastColumn();
  if (!lastColumn) throw new Error("Dept_Allocation has no header row.");
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const index = buildColIdx_(headers);
  const columns = {
    its: findColumnIndex_(index, [
      "ITS", "Teacher ITS", "ITS Number", "ITS No", "ITS_No", "ITS ID", "ITS_ID",
      "ITSID", "ItsID", "TeacherITS"
    ]),
    department: findColumnIndex_(index, [
      "department", "department_en", "department english", "DepartmentName", "Department Name"
    ]),
    departmentAr: findColumnIndex_(index, [
      "department_ar", "department ar", "arabic department", "DepartmentNameAR",
      "Department Name AR", "DepartmentName_Ar"
    ]),
    designation: findColumnIndex_(index, ["designation", "designations"]),
    responsibility: findColumnIndex_(index, ["responsibility", "responsibilities"]),
    deptResponsibilitiesMaster: findColumnIndex_(index, [
      "dept_responsibilities_Master", "dept responsibilities master",
      "dept_responsibilities_Master field details", "dept_responsibilities_master",
      "Department Responsibilities Master", "Responsibilities Master"
    ])
  };
  Object.keys(columns).forEach(function (key) {
    if (columns[key] === -1 && key !== "responsibility" && key !== "deptResponsibilitiesMaster") {
      throw new Error("Dept_Allocation is missing the " + key + " column.");
    }
  });
  if (columns.responsibility === -1 && columns.deptResponsibilitiesMaster === -1) {
    throw new Error("Dept_Allocation is missing a responsibility column.");
  }
  const responsibilityCol = columns.responsibility;

  const lastRow = sheet.getLastRow();
  const data = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, lastColumn).getDisplayValues()
    : [];
  const target = normaliseIts_(teacherIts);
  const matchingRows = [];
  data.forEach(function (row, offset) {
    if (normaliseIts_(row[columns.its]) === target) matchingRows.push(offset + 2);
  });

  const cleaned = assignments.map(function (assignment) {
    if (!assignment || typeof assignment !== "object") {
      throw new Error("Each department assignment must be an object.");
    }
    return {
      department: String(assignment.department || "").trim(),
      departmentAr: String(assignment.departmentAr || "").trim(),
      designation: String(assignment.designation || "").trim(),
      responsibility: String(assignment.responsibility || "").trim()
    };
  }).filter(function (assignment) {
    return assignment.department || assignment.departmentAr ||
      assignment.designation || assignment.responsibility;
  });

  const existingCount = matchingRows.length;
  if (cleaned.length > existingCount) {
    for (let i = existingCount; i < cleaned.length; i++) {
      matchingRows.push(lastRow + 1 + i - existingCount);
    }
  }

  for (let i = 0; i < Math.max(matchingRows.length, cleaned.length); i++) {
    const rowNumber = matchingRows[i];
    if (i < cleaned.length) {
      const assignment = cleaned[i];
      sheet.getRange(rowNumber, columns.its + 1).setValue(teacherIts);
      sheet.getRange(rowNumber, columns.department + 1).setValue(assignment.department);
      sheet.getRange(rowNumber, columns.departmentAr + 1).setValue(assignment.departmentAr);
      sheet.getRange(rowNumber, columns.designation + 1).setValue(assignment.designation);
      if (responsibilityCol !== -1) {
        sheet.getRange(rowNumber, responsibilityCol + 1).setValue(assignment.responsibility);
      }
    } else if (matchingRows[i]) {
      sheet.getRange(rowNumber, columns.department + 1, 1, 1).clearContent();
      sheet.getRange(rowNumber, columns.departmentAr + 1, 1, 1).clearContent();
      sheet.getRange(rowNumber, columns.designation + 1, 1, 1).clearContent();
      if (responsibilityCol !== -1) {
        sheet.getRange(rowNumber, responsibilityCol + 1, 1, 1).clearContent();
      }
    }
  }
  return { success: true };
}

// Saves a teacher's Daerat to their Teacher_Profile row (when they have one) and to their own
// 1449Working rows (when the sheet has a Daerat column). Writing both keeps them in step, so clearing
// the value also clears the old 1449Working value that the profile would otherwise fall back to.
function syncTeacherDaera_(its, rowNumbers, daera) {
  const teacherIts = String(its || "").trim();
  if (!teacherIts) throw new Error("Teacher ITS is required.");
  const value = String(daera || "").trim();
  const expectedIts = normaliseIts_(teacherIts);
  const targets = [];

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const profileSheet = getOptionalNamedSheet_(CONFIG.teacherProfileSheetName);
    if (profileSheet) {
      const pValues = profileSheet.getDataRange().getDisplayValues();
      if (pValues.length) {
        const pIndex = buildColIdx_(pValues[0].map(function (h) { return String(h || "").trim(); }));
        const pItsCol = findColumnIndex_(pIndex, [
          "ITS", "Teacher ITS", "ITS Number", "ITS No", "ITS_No", "ITS ID", "ITS_ID",
          "ITSID", "ItsID", "TeacherITS"
        ]);
        const pDaeraCol = findColumnIndex_(pIndex, [
          "Daera", "Daerat", "Ustad_Daera", "Ustad Daera", "Daerat_Name", "Daerat Name"
        ]);
        if (pItsCol !== -1 && pDaeraCol !== -1) {
          for (let r = 1; r < pValues.length; r++) {
            if (normaliseIts_(pValues[r][pItsCol]) === expectedIts) {
              profileSheet.getRange(r + 1, pDaeraCol + 1).setValue(value);
              targets.push("Teacher_Profile");
              break;
            }
          }
        }
      }
    }

    const uniqueRows = Array.from(new Set((Array.isArray(rowNumbers) ? rowNumbers : []).map(function (rowNumber) {
      const number = Number(rowNumber);
      if (!Number.isInteger(number) || number < 2) throw new Error("Invalid teacher sheet row.");
      return number;
    })));
    if (uniqueRows.length) {
      const sheet = getSheet_();
      const lastColumn = sheet.getLastColumn();
      if (!lastColumn) throw new Error("The workload sheet has no header row.");
      const index = buildColIdx_(sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0]);
      const itsCol = findColumnIndex_(index, ["ITS", "Teacher ITS", "ITS Number"]);
      const daeraCol = findColumnIndex_(index, [
        "Ustad_Daera", "USTAD_DAERA", "ustad_daera", "ustadDaera",
        "Ustad Daera", "Daera", "Daerat", "Daerat_Name", "Daerat Name"
      ]);
      if (itsCol === -1) throw new Error("The workload sheet is missing an ITS column.");
      if (daeraCol !== -1) {
        const lastRow = sheet.getLastRow();
        uniqueRows.forEach(function (rowNumber) {
          if (rowNumber > lastRow) throw new Error("A selected row is outside the workload sheet.");
          const rowIts = sheet.getRange(rowNumber, itsCol + 1).getDisplayValue();
          if (normaliseIts_(rowIts) !== expectedIts) {
            throw new Error("A selected row does not belong to this teacher. Reload the page and try again.");
          }
        });
        uniqueRows.forEach(function (rowNumber) {
          sheet.getRange(rowNumber, daeraCol + 1).setValue(value);
        });
        targets.push(CONFIG.sheetName);
      }
    }
  } finally {
    lock.releaseLock();
  }

  if (!targets.length) {
    throw new Error("Nowhere to save the Daerat: the teacher is not in Teacher_Profile and has no " +
      CONFIG.sheetName + " rows with a Daerat column.");
  }
  return { success: true, target: targets.join(" + ") };
}

function syncMusaid_(rowNumbers, musaid, expect) {
  if (!Array.isArray(rowNumbers) || !rowNumbers.length) {
    throw new Error("At least one sheet row is required.");
  }
  const uniqueRows = Array.from(new Set(rowNumbers.map(function (rowNumber) {
    const number = Number(rowNumber);
    if (!Number.isInteger(number) || number < 2) throw new Error("Invalid sheet row.");
    return number;
  })));
  const sheet = getSheet_();
  const lastColumn = sheet.getLastColumn();
  if (!lastColumn) throw new Error("The workload sheet has no header row.");
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const index = buildColIdx_(headers);
  const musaidCol = findColumnIndex_(index, ["Musaid", "Musanid"]);
  if (musaidCol === -1) throw new Error("The workload sheet is missing a Musaid column.");
  const value = String(musaid || "").trim();
  const expectations = expect && typeof expect === "object" ? expect : {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const lastRow = sheet.getLastRow();
    uniqueRows.forEach(function (rowNumber) {
      if (rowNumber > lastRow) throw new Error("A selected row is outside the workload sheet.");
      checkRowMatches_(sheet, index, rowNumber, expectations[rowNumber]);
    });
    uniqueRows.forEach(function (rowNumber) {
      sheet.getRange(rowNumber, musaidCol + 1).setValue(value);
    });
  } finally {
    lock.releaseLock();
  }
  return { success: true, updatedRows: uniqueRows.length };
}

function normaliseIts_(value) {
  return String(value || "").trim().toLowerCase();
}

function findColumnIndex_(index, names) {
  for (let i = 0; i < names.length; i++) {
    const key = names[i].toLowerCase();
    if (index[key] !== undefined) return index[key];
  }
  return -1;
}

function normaliseTeacherMatch_(value) {
  return String(value || "").toLowerCase()
    .replace(/[\u2018\u2019\u201b\u02bb]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

function matchesTeacherHistory_(name, its, historyAssignment) {
  const history = normaliseTeacherMatch_(historyAssignment);
  if (!history) return false;
  return [name, its].some(function (value) {
    const candidate = normaliseTeacherMatch_(value);
    return candidate && (candidate === history ||
      candidate.indexOf(history) !== -1 || history.indexOf(candidate) !== -1);
  });
}

function isEssayEligible_(bookName, classValue) {
  const book = normaliseTeacherMatch_(bookName);
  const classNumber = Number(classValue);
  if (classNumber >= 1 && classNumber <= 4) {
    return book === "essay" || book === "english";
  }
  if (classNumber >= 5 && classNumber <= 7) {
    return book === "almasul" || book === "literature";
  }
  return false;
}

function syncRow_(rowNumber, newIts, newName, expect) {
  const number = Number(rowNumber);
  if (!Number.isInteger(number) || number < 2) {
    throw new Error("Invalid sheet row.");
  }
  const sheet = getSheet_();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const index = buildColIdx_(headers);
  const itsCol = findColumnIndex_(index, ["ITS"]);
  const nameCol = findColumnIndex_(index, ["Name"]);
  if (itsCol === -1 || nameCol === -1) {
    throw new Error("The workload sheet is missing its ITS or Name column.");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (number > sheet.getLastRow()) throw new Error("This row is outside the workload sheet.");
    checkRowMatches_(sheet, index, number, expect);
    sheet.getRange(number, itsCol + 1).setValue(String(newIts || ""));
    sheet.getRange(number, nameCol + 1).setValue(String(newName || ""));
  } finally {
    lock.releaseLock();
  }
  return { success: true };
}

// The dashboard sends the class, section, subject and book it saw on a row. If the sheet row now holds
// something else (rows were sorted, inserted or deleted), refuse the write instead of changing the wrong row.
function checkRowMatches_(sheet, index, rowNumber, expect) {
  if (!expect || typeof expect !== "object") return;
  const fields = [
    ["class", ["Class"]], ["section", ["Section"]],
    ["subject", ["Subject"]], ["bookName", ["BookName"]]
  ];
  const row = sheet.getRange(rowNumber, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  fields.forEach(function (field) {
    if (expect[field[0]] === undefined) return;
    const col = findColumnIndex_(index, field[1]);
    if (col === -1) return;
    const actual = String(row[col] || "").trim().toLowerCase();
    const wanted = String(expect[field[0]] || "").trim().toLowerCase();
    if (actual !== wanted) {
      throw new Error("Sheet row " + rowNumber + " has changed since the dashboard loaded " +
        "(rows may have been sorted or inserted). Reload the page and try again.");
    }
  });
}

function getTeacherPhotos_() {
  if (!CONFIG.photoFolderId || CONFIG.photoFolderId.indexOf("PASTE_") === 0) return {};
  const entries = [];
  collectPhotoEntries_(DriveApp.getFolderById(CONFIG.photoFolderId), entries);

  // Each photo is cached under its file id + modified time, so edits invalidate it.
  const cache = CacheService.getScriptCache();
  const cached = cache.getAll(entries.map(function (e) { return e.cacheKey; }));
  const result = {};
  const toStore = {};
  entries.forEach(function (entry) {
    let photo = cached[entry.cacheKey];
    if (!photo) {
      photo = photoDataUri_(entry.file);
      if (photo.length < 95000) toStore[entry.cacheKey] = photo;
    }
    result[entry.its] = photo;
  });
  if (Object.keys(toStore).length) {
    try { cache.putAll(toStore, 21600); } catch (err) { /* cache is best effort */ }
  }
  return result;
}

// Small thumbnails keep the payload light; fall back to the original image.
function photoDataUri_(file) {
  let blob = null;
  try { blob = file.getThumbnail(); } catch (err) { blob = null; }
  if (!blob) blob = file.getBlob();
  return "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
}

function collectPhotoEntries_(folder, entries) {
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (String(file.getMimeType()).toLowerCase().indexOf("image/") !== 0) continue;
    const match = file.getName().trim().match(/(?:^|[^0-9])(\d{8})(?:[^0-9]|$)/);
    if (!match) continue;
    entries.push({
      its: match[1],
      file: file,
      cacheKey: "photo:" + file.getId() + ":" + file.getLastUpdated().getTime()
    });
  }
  const folders = folder.getFolders();
  while (folders.hasNext()) collectPhotoEntries_(folders.next(), entries);
}

function getSheet_() {
  return getNamedSheet_(CONFIG.sheetName);
}

function getNamedSheet_(name) {
  const match = getOptionalNamedSheet_(name);
  if (!match) throw new Error("Sheet tab not found: " + name);
  return match;
}

function getOptionalNamedSheet_(name) {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.spreadsheetId);
  if (!name) return spreadsheet.getSheets()[0] || null;
  const wanted = name.toLowerCase();
  return spreadsheet.getSheets().find(function (sheet) {
    return sheet.getName().toLowerCase() === wanted;
  }) || null;
}

function findArabicBook_(headers, row, index) {
  const exact = getCol_(index, row, ["BookName_AR", "BookName_Ar", "BookNameAR", "BookName AR", "Book_AR", "BookAR"]);
  if (exact) return String(exact).trim();
  for (let i = 0; i < headers.length; i++) {
    const h = String(headers[i] || "").toLowerCase().replace(/[^a-z\u0600-\u06ff]/g, "");
    const isBook = h.indexOf("book") !== -1 || h.indexOf("\u0643\u062a\u0627\u0628") !== -1;
    const isArabic = /ar$/.test(h) || h.indexOf("arabic") !== -1 || h.indexOf("\u0639\u0631\u0628") !== -1;
    if (isBook && isArabic && row[i] !== "") return String(row[i]).trim();
  }
  return "";
}

function buildColIdx_(headers) {
  const index = {};
  headers.forEach(function (header, i) {
    const key = String(header || "").trim();
    index[key] = i;
    index[key.toLowerCase()] = i;
  });
  return index;
}

function getCol_(index, row, names) {
  for (let i = 0; i < names.length; i++) {
    const position = index[names[i]] !== undefined ? index[names[i]] : index[names[i].toLowerCase()];
    if (position !== undefined && row[position] !== "") return row[position];
  }
  return "";
}

function findHeader_(headers, names) {
  for (let i = 0; i < names.length; i++) {
    const wanted = names[i].toLowerCase();
    for (let j = 0; j < headers.length; j++) {
      if (String(headers[j]).toLowerCase() === wanted) return headers[j];
    }
  }
  return "";
}

function json_(payload, status) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
