# DPWH Road Condition Monitoring and Evaluation Dashboard (RCMED)

RCMED is a web application for tracking the condition of road infrastructure. Users upload road photos or videos for a project site, an AI model detects and classifies road damage in the images, and the results are shown on a dashboard and an interactive map. The app can also generate PDF, Excel, or CSV reports of the collected data, filtered by project, date range, damage type, and severity.

This repository contains two parts:

- `backend/` - a Django REST Framework API that handles authentication, projects, image uploads, AI damage detection, and report generation.
- `frontend/` - a React application that provides the user interface: dashboard, map, project management, and reports.

Data (accounts, projects, detections, and reports) is stored in a Postgres database hosted on Supabase, and uploaded images and generated report files are stored in Supabase Storage.

## Main features

- Account registration and login, with separate permissions for regular users and admin accounts.
- Create projects tied to a location, and upload photos, videos, or a zip/rar archive containing either — archives are extracted automatically and everything inside is processed the same way as a direct upload.
- Run AI detection on uploaded media using one of two YOLO models (YOLOv11 or YOLOv8-Segmentation) to identify cracks, alligator cracks, potholes, and pumping or depression damage.
- Dashboard with summary counts and severity breakdowns.
- Interactive map showing where each detected damage is located.
- Generate reports in PDF, Excel, or CSV format, filtered by project, date range, damage category, and severity level, with a report history that can be viewed, downloaded, or deleted.
- Admin page for managing user accounts.

## Technology used

Backend: Python, Django, Django REST Framework, Simple JWT for authentication, Ultralytics YOLO for AI detection, OpenCV and Pillow for image handling, ReportLab and openpyxl for report files, and the Supabase Python client for database and storage access.

Frontend: React, React Router, Recharts for charts, Leaflet and ArcGIS for maps, and the xlsx library for reading spreadsheet files in the browser.

## Project structure

```
dpwh-rcmed/
  backend/
    ai/            AI model wrappers and image processing helpers
    api/            Django app: models, views, serializers, migrations
    bin/            Bundled UnRAR.exe used for .rar archive uploads on Windows
    dpwh_rcmed/     Django project settings and URL configuration
    models/         YOLO model weight files used for detection
    manage.py
    requirements.txt
  frontend/
    public/
    src/
      components/   Reusable UI pieces, grouped by feature
      pages/         Top level pages such as Dashboard, Map, Reports, Admin
      services/      Functions that call the backend API
      context/        Shared React state (authentication, damage data)
    package.json
```

## Requirements

- Python 3.10 or newer
- Node.js 18 or newer, with npm
- A Supabase project (used for the database and file storage)

## Setting up the backend

1. Open a terminal in the `backend` folder.
2. Create and activate a virtual environment.

   ```
   python -m venv venv
   venv\Scripts\activate        (Windows)
   source venv/bin/activate      (macOS or Linux)
   ```

3. Install the required packages.

   ```
   pip install -r requirements.txt
   ```

4. Copy `.env.example` to `.env`, then fill in your own values (Django secret key, Supabase URL and key, database connection string, JWT secret, and email credentials for password reset emails).

5. Apply the database migrations.

   ```
   python manage.py migrate
   ```

6. Start the development server.

   ```
   python manage.py runserver
   ```

   The API will be available at `http://127.0.0.1:8000/api`.

## Setting up the frontend

1. Open a separate terminal in the `frontend` folder.
2. Install the required packages.

   ```
   npm install
   ```

3. Create a `.env` file in the `frontend` folder with the following values, adjusted to match your setup:

   ```
   REACT_APP_API_URL=http://127.0.0.1:8000/api
   REACT_APP_SUPABASE_URL=https://your-project.supabase.co
   REACT_APP_SUPABASE_ANON_KEY=your-anon-key
   ```

4. Start the development server.

   ```
   npm start
   ```

   The app will open at `http://localhost:3000`.

## Notes on the AI models

The YOLO model weight files are included in `backend/models/`. Running detection requires the packages listed under the "AI / computer vision" section of `requirements.txt` (Ultralytics, OpenCV, Pillow). These are larger downloads and may take a few minutes to install.

## Notes on zip/rar upload support

Uploading a `.zip` archive works out of the box, no setup needed — Python's standard library handles it.

Uploading a `.rar` archive needs an external `unrar` program installed on the machine running the backend, since there is no built-in way to read RAR files in Python:

- **Windows (this repo)**: a small freeware console build of UnRAR from RARLab is already included at `backend/bin/UnRAR.exe`, so RAR extraction works immediately with no setup. The code only uses this bundled copy if it finds the file there; it does not require installing anything system-wide or adding it to PATH.
- **Linux or macOS**: this bundled copy is a Windows executable and will not run, so the server needs `unrar` (or `unar`/`bsdtar`) installed through its package manager, for example `apt install unrar` on Debian/Ubuntu or `brew install unrar` on macOS. If it's missing, `.rar` uploads fail gracefully with a clear error message instead of crashing — everything else keeps working.

Either way, files inside an archive that aren't recognized as an image or video (for example a `.txt` or `.pdf`) are skipped and reported back, not treated as an error.

## Environment variables

Never commit a real `.env` file. The repository only tracks `backend/.env.example`, which lists the variable names without real values. Each person running the project should create their own `.env` files locally with their own credentials.
