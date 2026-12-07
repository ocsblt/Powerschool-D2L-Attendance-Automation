/*
	- Purpose: Extract a list of students who haven't accessed their e-learing courses in D2L for n days (n is configured in .env file)

*/

require('dotenv').config();
const axios = require('axios');
const fs = require('fs');
const path = require('path'); 

// --- Configuration Variables (Loaded from .env) ---
const { D2L_HOST, D2L_CLIENT_ID, D2L_CLIENT_SECRET, D2L_REFRESH_TOKEN } = process.env;
const TOKEN_ENDPOINT = "https://auth.brightspace.com/core/connect/token";

// --- D2L API Versions & Constants ---
const LP_VERSION = '1.31'; 
const LE_VERSION = '1.9';  
const myDomain = ""; 
const COURSEOFFERING = 3; 

// --- D2L Role IDs (CONFIRMED) ---
const STUDENT_ROLE_ID = 1335; 
const ELEMSTUDENT_ROLE_ID = 1341; 

// --- D2L Board-Specific Filters ---
const BSIDELEARN = ""; 


// =========================================================================================
//                                 UTILITY FUNCTIONS
// =========================================================================================

/**
 * Executes a token refresh using the stored Refresh Token and updates the .env file.
 * @returns {string} The new, short-lived Access Token.
 */
async function refreshAndStoreToken() {
    console.log("1. Refreshing Access Token...");
    const params = new URLSearchParams();
    params.append('grant_type', 'refresh_token');
    params.append('refresh_token', D2L_REFRESH_TOKEN);
    params.append('client_id', D2L_CLIENT_ID);
    params.append('client_secret', D2L_CLIENT_SECRET);

    try {
        const response = await axios.post(TOKEN_ENDPOINT, params, {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });

        const { access_token, refresh_token: new_refresh_token } = response.data;

        // CRITICAL: Overwrite the stored refresh token with the new one 
        const oldEnvContent = fs.readFileSync('.env', 'utf8');
        const refreshRegex = new RegExp(`(D2L_REFRESH_TOKEN=)("|'|)${D2L_REFRESH_TOKEN}("|'|)\\s*`, 's');
        const newEnvContent = oldEnvContent.replace(refreshRegex, `$1${new_refresh_token}\n`);
        
        fs.writeFileSync('.env', newEnvContent);
        
        console.log("   ✅ Token refreshed and new Refresh Token saved to .env.");
        return access_token;

    } catch (error) {
        console.error("   ❌ ERROR refreshing token:", error.response ? error.response.data : error.message);
        throw new Error("Failed to refresh token.");
    }
}

/**
 * Executes a generic authenticated GET request to the D2L API.
 */
async function apiGet(endpoint, accessToken) {
    const url = `${D2L_HOST}${endpoint}`;
    const headers = { 'Authorization': `Bearer ${accessToken}` };
    const response = await axios.get(url, { headers });
    return response.data;
}


// =========================================================================================
//                                 CORE LOGIC FUNCTIONS
// =========================================================================================

/**
 * Replicates semester code and date calculation logic.
 */
function getSemesterCodeAndDates() {
    let semesterCode = [];
    let startDate, endDate;
    let today = new Date();
    let year, yearPlusOne;

    if (today.getMonth() > 7) { 
        let fullYear = today.getFullYear();
        year = fullYear % 100;
        yearPlusOne = year + 1;
        semesterCode.push(year + "" + yearPlusOne + "Sem1");
        startDate = new Date(fullYear, 07, 15); 
        endDate = new Date(fullYear + 1, 01, 15); 
    } 
    else if (today.getMonth() == 0) { 
        let fullYear = today.getFullYear();
        yearPlusOne = fullYear % 100;
        year = yearPlusOne - 1;
        semesterCode.push(year + "" + yearPlusOne + "Sem1");
        startDate = new Date(fullYear - 1, 07, 15); 
        endDate = new Date(fullYear, 01, 15); 
    } 
    else if (today.getMonth() < 6) { 
        let fullYear = today.getFullYear();
        yearPlusOne = fullYear % 100;
        year = yearPlusOne - 1;
        semesterCode.push(year + "" + yearPlusOne + "Sem2");
        startDate = new Date(fullYear, 00, 15); 
        endDate = new Date(fullYear, 06, 15); 
    } 
    else { 
        let fullYear = today.getFullYear();
        yearPlusOne = fullYear % 100;
        year = yearPlusOne - 1;
        semesterCode.push(year + "" + yearPlusOne + "SS");
        startDate = new Date(fullYear, 05, 15); 
        endDate = new Date(fullYear, 07, 15); 
    }
    
    if (myDomain == "hwdsb.elearningontario.ca") {
        let semesterCodeTemp = semesterCode[0];
        semesterCode[0] = semesterCodeTemp.substr(0, 4) + "EL" + semesterCodeTemp.substr(4);
        semesterCode.push(semesterCode[0] + "T1"); 
        semesterCode.push(semesterCode[0] + "T2"); 
    }

    return { semesterCode, startDate, endDate };
}


/**
 * Retrieves all course offerings, applying filters based on semester, 'EL_'
 */
async function getCourseIds(accessToken) {
    const { semesterCode, startDate, endDate } = getSemesterCodeAndDates();
    let courseList = [];
    let bookmark = "";
    let hasMoreItems = true;
    
    console.log(`2. Fetching Course IDs for codes: ${semesterCode.join(', ')}`);
    
    while (hasMoreItems) {
        let endpoint = `/d2l/api/lp/${LP_VERSION}/enrollments/myenrollments/`;
        let params = new URLSearchParams({
            orgUnitTypeId: COURSEOFFERING,
            isActive: "true",
            startDateTime: startDate.toISOString(),
            endDateTime: endDate.toISOString(),
            bookmark: bookmark
        });
        
        try {
            const data = await apiGet(`${endpoint}?${params.toString()}`, accessToken);

            for (const item of data.Items) {
                const orgUnit = item.OrgUnit;
                const orgUnitCode = orgUnit.Code;

                // --- COURSE FILTERING (Replicating lines 1249-1256 for non-Teachers) ---
                const isELCourse = orgUnitCode && orgUnitCode.includes("EL_");
                const isNotHomeRoom = orgUnitCode && !orgUnitCode.includes("HomeRoom");
                const isVirtual = orgUnitCode && orgUnitCode.length > 12 && orgUnitCode.charAt(12) === "V";
                const isSemesterCourse = semesterCode.some(code => orgUnitCode.includes(code));
                
                //if (isELCourse && isNotHomeRoom && isVirtual && isSemesterCourse) {
				if (isELCourse && isNotHomeRoom && isSemesterCourse) {	
                    if (!courseList.some(c => c.id === orgUnit.Id)) {
                        courseList.push({
                            id: orgUnit.Id,
                            name: orgUnit.Name,
                            code: orgUnit.Code
                        });
                    }
                }
            }

            if (data.PagingInfo && data.PagingInfo.HasMoreItems) {
                bookmark = data.PagingInfo.Bookmark;
            } else {
                hasMoreItems = false;
            }
        } catch (error) {
            console.error(`   - ⚠️ Error fetching enrollment data (Page ${bookmark || 'Start'}):`, error.message);
            hasMoreItems = false;
        }
    }
    
    console.log(`   ✅ Found ${courseList.length} relevant course offerings.`);
    return courseList;
}

/**
 * Processes classlists, filters for absence, and generates the CSV string.
 */
async function generateAttendanceReport(courseList, accessToken) {
    
    // --- 1. CONFIGURATION AND DATE CAPTURE ---
    const daysAccess = parseInt(process.env.DAYS_WITHOUT_ACCESS, 10);
    let DAYS_WITHOUT_ACCESS;

    if (isNaN(daysAccess) || daysAccess < 1) {
        console.error("❌ ERROR: DAYS_WITHOUT_ACCESS in .env is invalid. Using default 1 day.");
        DAYS_WITHOUT_ACCESS = 1; 
    } else {
        DAYS_WITHOUT_ACCESS = daysAccess;
    }
    
    // CAPTURE THE CURRENT DATE FOR THE NEW COLUMN
    const extractionDate = new Date();
    const extractedDateStr = extractionDate.toLocaleDateString(); 
    // ----------------------------------------

    console.log(`3. Generating report for ${courseList.length} courses (Filter: ${DAYS_WITHOUT_ACCESS} days)...`);
    
    // 1. Calculate Absence Date
    const absentDate = new Date();
    absentDate.setDate(absentDate.getDate() - DAYS_WITHOUT_ACCESS);
    
    // UPDATE CSV HEADER: Added "Extracted Date" column
    let saveString = "Last Name,First Name,OEN,UserName,Email,Last Accessed,Section,Extracted Date\n";
    let processedCount = 0;

    for (const course of courseList) {
        try {
            const classlistData = await apiGet(`/d2l/api/le/${LE_VERSION}/${course.id}/classlist/`, accessToken);
            
            // 2. Filter Absent Students (Lines 1295-1315)
            const absentStudents = classlistData
                // Filter 1: Role Check (1335 or 1341)
                .filter(student => student.RoleId == STUDENT_ROLE_ID || student.RoleId == ELEMSTUDENT_ROLE_ID)
                
                // Filter 2: OEN Check (MUST be purely numeric, fixing the 5-student discrepancy)
                .filter(student => {
                    const oen = student.OrgDefinedId;
                    return oen && /^\d+$/.test(oen); 
                })
                
                // Filter 3: Absence Check
                .filter(student => {
                    const lastAccessedDate = student.LastAccessed ? new Date(student.LastAccessed) : null;
                    return lastAccessedDate === null || lastAccessedDate < absentDate;
                });
            
            // 3. Format Data and Build CSV
            for (const student of absentStudents) {
                
                // Replicate OEN formatting logic (lines 1307-1311)
                let tempOEN = student.OrgDefinedId.toString() || "";
                if (tempOEN) {
                    if (tempOEN.length == 8) {
                        tempOEN = "0" + tempOEN; 
                    }
                    if (tempOEN.length >= 9) {
                        tempOEN = tempOEN.substr(0, 3) + "-" + tempOEN.substr(3, 3) + "-" + tempOEN.substr(6, 3);
                    }
                } else {
                    tempOEN = "N/A";
                }
                
                const lastAccessStr = student.LastAccessed ? new Date(student.LastAccessed).toLocaleString() : "Hasn't logged in";

                // UPDATE CSV RECORD: Appending the new Extracted Date column
                saveString += `"${student.LastName}","${student.FirstName}","${tempOEN}","${student.Username}","${student.Email}","${lastAccessStr}","${course.code}","${extractedDateStr}"\n`;
            }

            processedCount++;
        } catch (error) {
            console.error(`   - ⚠️ Error fetching classlist for Course ID ${course.id} (${course.code}):`, error.message);
        }
    }
    
    console.log(`   ✅ Finished processing ${processedCount} courses.`);
    return saveString;
}


// =========================================================================================
//                                MAIN EXECUTION
// =========================================================================================

async function main() {
    
	// Check whether this run should only refresh the D2L token.
    const refreshOnly = process.argv.includes('--refresh-only');	

    // Check for critical configuration before starting
    if (!D2L_HOST || !D2L_CLIENT_ID || !D2L_CLIENT_SECRET || !D2L_REFRESH_TOKEN) {
        console.error("❌ Configuration Error: D2L_HOST, D2L_CLIENT_ID, D2L_CLIENT_SECRET, or D2L_REFRESH_TOKEN is missing from .env");
        process.exit(1);
    }
    if (!process.env.DAYS_WITHOUT_ACCESS) {
        console.error("❌ Configuration Error: DAYS_WITHOUT_ACCESS is missing from .env. Please set it (e.g., DAYS_WITHOUT_ACCESS=7).");
        process.exit(1);
    }

    try {
		
		// Always refresh and store the rotated token first.
		const accessToken = await refreshAndStoreToken();
		
		// If refresh-only mode is enabled, stop here.
        if (refreshOnly) {
            console.log("Refresh-only mode completed. Attendance extraction was skipped.");
            return;
        }
		
		// Define the output folder name
		const OUTPUT_DIR = path.join(__dirname, 'Data'); 
	
        // Ensure the Data directory exists
        if (!fs.existsSync(OUTPUT_DIR)) {
            console.log(`Creating output directory: ${OUTPUT_DIR}`);
            fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        }
        
        
        const courseList = await getCourseIds(accessToken);
        
        if (courseList.length === 0) {
            console.log("No course IDs found. Report generation skipped.");
            return;
        }

        const csvOutput = await generateAttendanceReport(courseList, accessToken);
        
        // Save to CSV file
        const todayDate = new Date();
        const timestamp = todayDate.toISOString().replace(/:/g, '-').slice(0, 19); 
        const filename = `AccessData_${timestamp}.csv`;
        
        // Construct the full path
        const filePath = path.join(OUTPUT_DIR, filename);

        fs.writeFileSync(filePath, csvOutput);
        console.log(`\nSUCCESS: Report saved to ${filePath}`);

    } catch (error) {
        console.error("\nFATAL ERROR: Report failed.", error.message);
        process.exit(1);
    }
}

main();