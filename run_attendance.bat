@echo off

:: ======================================================
:: Batch: D2L to PS e-learning Attendance Update
:: Runs every Monday for the previous week's attendance
:: Skips execution if the previous week contains any dates in skip_week.txt
:: ======================================================

:: 1. Setup Date/Time
set LOG_DATE=%date:~10,4%-%date:~4,2%-%date:~7,2%
set LOG_TIME=%time:~0,2%-%time:~3,2%
set LOG_TIME=%LOG_TIME: =0%

:: 2. Set Directory Path
set SCRIPT_DIR=C:\Integrations\D2L_to_PS_Attendance
set BATCH_LOG=%SCRIPT_DIR%\Logs\Batch_Log_%LOG_DATE%T%LOG_TIME%.log

cd /d "%SCRIPT_DIR%"

:: 3. Log process start
echo ====================================================== >> "%BATCH_LOG%"
echo PROCESS START: %date% %time% >> "%BATCH_LOG%"
echo ====================================================== >> "%BATCH_LOG%"

:: 4. Check whether the previous week contains any dates in skip_week.txt
:: If skipped, refresh D2L token and skip attendance processing.
echo Checking for skipped weeks...
node check_exam_week.js >> "%BATCH_LOG%" 2>&1

if errorlevel 1 (
    echo ====================================================== >> "%BATCH_LOG%"
    echo WEEK IS IN SKIP LIST. SKIPPING ATTENDANCE PROCESSING. >> "%BATCH_LOG%"
	echo ====================================================== >> "%BATCH_LOG%"
	
	:: Refresh D2L token only; do not generate attendance report
	echo Refreshing D2L token...
	node attendance_report.js --refresh-only >> "%BATCH_LOG%" 2>&1
	if errorlevel 1 goto :failure
	
	:: Send skip notification
	node send_email.js skip >> "%BATCH_LOG%" 2>&1
	if errorlevel 1 goto :failure
	
	echo ====================================================== >> "%BATCH_LOG%"
    echo SKIP WEEK COMPLETED SUCCESSFULLY: %date% %time% >> "%BATCH_LOG%"
    echo ====================================================== >> "%BATCH_LOG%"
    exit /b 0
)

:: 5. Run Step 1: D2L Extraction to .csv file
echo Running Extraction...
node attendance_report.js >> "%BATCH_LOG%" 2>&1
if errorlevel 1 goto :failure

:: 6. Run Step 2: Update student attendance in PS
echo Running Update...
node attendance_update.js >> "%BATCH_LOG%" 2>&1
if errorlevel 1 goto :failure

:: 7. Send csv file to elearning team
echo Sending email to elearning team...
node send_email.js >> "%BATCH_LOG%" 2>&1
if errorlevel 1 goto :failure

:: Success Path
echo ====================================================== >> "%BATCH_LOG%"
echo PROCESS COMPLETED SUCCESSFULLY: %date% %time% >> "%BATCH_LOG%"
echo ====================================================== >> "%BATCH_LOG%"
exit /b 0

:failure
echo ====================================================== >> "%BATCH_LOG%"
echo !!! PROCESS FAILED !!! CHECK LOGS ABOVE. >> "%BATCH_LOG%"
echo ERROR EXIT TIME: %time% >> "%BATCH_LOG%"
echo ====================================================== >> "%BATCH_LOG%"
node send_email.js failure >> "%BATCH_LOG%" 2>&1
exit /b 1