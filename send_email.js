/*
    - Purpose: Send weekly eLearn attendance CSV to elearning team.
               If no CSV found, notify the Admin.
               If called with 'skip' argument, notify the Admin that the process was skipped due to exam/break/week.
               If called with 'failure' argument, notify the Admin that the process failed.
*/

const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');

// Load credentials and token
const CREDENTIALS_PATH = 'credentials.json';
const TOKEN_PATH = 'token.json';

const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
const token = JSON.parse(fs.readFileSync(TOKEN_PATH));

const { client_id, client_secret, redirect_uris } = credentials.installed;

// Create OAuth2 client
const oAuth2Client = new google.auth.OAuth2(
  client_id,
  client_secret,
  redirect_uris[0]
);

// Set the tokens (including refresh token)
oAuth2Client.setCredentials(token);

const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });

// Paths
const DATA_FOLDER = path.join(__dirname, 'Data');
const PROCESSED_FOLDER = path.join(__dirname, 'Processed Data');

// --- Helper: get today's CSV ---
function getLatestCSV() {
    const files = fs.readdirSync(DATA_FOLDER)
        .filter(f => f.endsWith('.csv'))
        .map(f => ({ file: f, time: fs.statSync(path.join(DATA_FOLDER, f)).mtime }))
        .sort((a, b) => b.time - a.time);
    return files.length ? path.join(DATA_FOLDER, files[0].file) : null;
}

// --- Helper: format date as "Mon Feb 16" ---
function formatDate(date) {
  const options = { month: 'short', day: 'numeric' };
  return date.toLocaleDateString('en-US', options);
}

// --- Helper: calculate previous week Monday–Friday ---
function getPreviousWeekDates() {
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0 = Sunday, 1 = Monday

  const monday = new Date(today);
  monday.setDate(today.getDate() - 7); // previous Monday
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);

  return { monday, friday };
}

// --- Helper: send email with CSV attachment ---
async function sendEmailWithAttachment(csvFilePath, to, bcc, subject, bodyText) {
  const fileContent = fs.readFileSync(csvFilePath).toString('base64');

  const boundary = `boundary_${Date.now()}`;
  const filename = path.basename(csvFilePath);

  const emailLines = [
    `To: ${to}`,
    `Bcc: ${bcc}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    bodyText,
    '',
    `--${boundary}`,
    'Content-Type: text/csv; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${filename}"`,
    '',
    fileContent,
    '',
    `--${boundary}--`,
  ];

  const raw = Buffer.from(emailLines.join('\r\n'))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });

  console.log(`Email sent: ${filename}`);
}

// --- Helper: send notification email (no attachment) ---
async function sendNotificationEmail(to, subject, bodyText) {
  const emailLines = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    bodyText,
  ];
  const raw = Buffer.from(emailLines.join('\r\n'))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });
  console.log(`Notification email sent to ${to}`);
}

// --- Main ---
async function main() {
  const csvFile = getLatestCSV();
  if (!csvFile) {
    console.log("No CSV file found for today's batch.");
	const { monday, friday } = getPreviousWeekDates();
	// Send email to Chloe's attention
	await sendNotificationEmail(
      'chloe.le@ocsb.ca',
      `Action Required: No eLearn Attendance Report Sent - Week ${formatDate(monday)} - ${formatDate(friday)}`,
      `Hi Chloe,\n\nNo CSV file was found in the Data folder for the week of ${formatDate(monday)} - ${formatDate(friday)}. No attendance report was sent to the eLearning team.\n\nPlease take a look.\n\nThank you.`
    );
    process.exit(0);
  }

  const { monday, friday } = getPreviousWeekDates();
  const subject = `Weekly eLearn Attendance Report - Week ${formatDate(monday)} - ${formatDate(friday)}`;
  const bodyText = `Hi eLearning team,\n\nPlease find attached the list of students who haven't accessed their eLearning courses in D2L for the week from ${formatDate(monday)} - ${formatDate(friday)}.\n\nThank you.`;
  
  try {
	// Send email to the elearning department
    await sendEmailWithAttachment(csvFile, 'elearning@ocsb.ca', 'chloe.le@ocsb.ca', subject, bodyText);

    // Move CSV after sending
    if (!fs.existsSync(PROCESSED_FOLDER)) fs.mkdirSync(PROCESSED_FOLDER, { recursive: true });
    fs.renameSync(csvFile, path.join(PROCESSED_FOLDER, path.basename(csvFile)));
    console.log(`Moved CSV to Processed Data`);
  } catch (err) {
    console.error("Error sending email:", err.message);
    process.exit(1);
  }
}

// --- Entry Point ---
const mode = process.argv[2];
if (mode === 'skip') {
  const { monday, friday } = getPreviousWeekDates();
  sendNotificationEmail(
    'chloe.le@ocsb.ca',
    `FYI: eLearn Attendance Process Skipped - Week ${formatDate(monday)} - ${formatDate(friday)}`,
    `Hi Chloe,\n\nThe weekly D2L to PowerSchool attendance update was skipped for the week of ${formatDate(monday)} - ${formatDate(friday)} due to an exam or credit recovery day.\n\nNo data was extracted from D2L and no attendance was updated in PowerSchool.\n\nThank you.`
  ).catch(err => { console.error(err.message); process.exit(1); });
} else if (mode === 'failure') {
  const { monday, friday } = getPreviousWeekDates();
  sendNotificationEmail(
    'chloe.le@ocsb.ca',
    `Action Required: eLearn Attendance Process Failed - Week ${formatDate(monday)} - ${formatDate(friday)}`,
    `Hi Chloe,\n\nThe weekly D2L to PowerSchool attendance update failed for the week of ${formatDate(monday)} - ${formatDate(friday)}.\n\nPlease check the batch log for details.\n\nThank you.`
  ).catch(err => { console.error(err.message); process.exit(1); });
} else {
  main();
}