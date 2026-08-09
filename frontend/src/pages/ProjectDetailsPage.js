// src/pages/ProjectDetailsPage.js
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Header from '../components/layout/Header';
import MapContainer from '../components/map/MapContainer';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Button from '../components/common/Button';
import { useDamageData } from '../context/DamageDataContext';
import { useAuth } from '../context/AuthContext';
import ConfirmModal from '../components/common/ConfirmModal';
import './ProjectDetailsPage.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

// fetch() has no upload-progress signal -- XHR is the only way to drive a real percentage bar.
const uploadWithProgress = (url, formData, token, onProgress) => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch (e) { /* non-JSON response body */ }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
    };

    xhr.onerror = () => reject(new Error('Network error during upload.'));

    xhr.send(formData);
  });
};

// Video/archive ingestion and AI inference both now run in Celery workers
// instead of blocking the request -- this polls the task-status endpoint
// every couple seconds until every task id is done, then returns the
// merged result (same shape the endpoint used to return synchronously).
const pollTaskStatus = async (projectId, taskIds, token) => {
  if (!taskIds || taskIds.length === 0) return null;

  while (true) {
    const response = await fetch(
      `${API_URL}/projects/${projectId}/task-status/?ids=${taskIds.join(',')}`,
      { headers: { 'Authorization': `Bearer ${token}` } }
    );
    const data = await response.json();
    if (data.ready) return data;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
};

const ProjectDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { loadAllDamages, allDamages } = useDamageData();
  const { checkIfUserIsAdmin } = useAuth();

  // Active operational component states
  const [project, setProject] = useState(null);
  const [mediaFiles, setMediaFiles] = useState([]);
  const [detections, setDetections] = useState([]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [selectedModel, setSelectedModel] = useState('YOLOv11 - Road Damage (Detection)');
  const [successBanner, setSuccessBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // TAB & TOGGLE DESIGN CONTROLLERS
  const [activeTab, setActiveTab] = useState('gallery'); // System Options: 'gallery' | 'detections'
  const [showAIDetections, setShowAIDetections] = useState(true);
  // Tracks which batch folders are collapsed (rather than which are open),
  // so a newly-appearing batch after a fresh upload starts expanded without
  // needing its id added anywhere first.
  const [closedBatchIds, setClosedBatchIds] = useState(new Set());
  const toggleBatchOpen = (batchId) => {
    setClosedBatchIds(prev => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  // ✅ DYNAMIC MULTI-SELECT DROPDOWN FILTER STATES
  const [selectedDamageTypes, setSelectedDamageTypes] = useState(['cracks', 'potholes', 'pumping_depression']);
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);

  // UPLOAD PROGRESS STATE
  const [uploadProgress, setUploadProgress] = useState(null); // 0-100, or null when idle

  // FRAME EXTRACTION RATE MODAL STATE -- shown when the selected upload
  // includes video or archive content (a zip/rar might contain videos),
  // since those need an fps setting before frame extraction can run.
  // Plain image uploads skip this modal entirely.
  const [showFrameRateModal, setShowFrameRateModal] = useState(false);
  const [pendingUploadFiles, setPendingUploadFiles] = useState([]);
  const [extractionFps, setExtractionFps] = useState(1);

  // MODEL-SELECTION MODAL STATE -- shown after upload finishes so the user
  // picks a model before anything actually gets processed.
  const [showModelModal, setShowModelModal] = useState(false);
  const [modelModalMedia, setModelModalMedia] = useState([]);

  // DELETE PROJECT CONFIRMATION STATE
  const [showDeleteProjectConfirm, setShowDeleteProjectConfirm] = useState(false);
  const [isDeletingProject, setIsDeletingProject] = useState(false);

  // GALLERY MULTI-SELECT STATE -- download is available to any user,
  // delete is admin-only (see checkIfUserIsAdmin() below).
  const [selectedMediaIds, setSelectedMediaIds] = useState(new Set());
  const [showDeleteMediaConfirm, setShowDeleteMediaConfirm] = useState(false);
  const [isDeletingMedia, setIsDeletingMedia] = useState(false);

  useEffect(() => {
    fetchProjectDetails();
  }, [id]);

  const fetchProjectDetails = async () => {
    try {
      setIsLoading(true);
      const token = localStorage.getItem('dpwh_rcmed_token');
      
      const projectRes = await fetch(`${API_URL}/projects/${id}/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (!projectRes.ok) throw new Error('Failed to retrieve project parameters.');
      const projectData = await projectRes.json();
      setProject(projectData);
      setMediaFiles(projectData.media_files || []);
      
      // Compile aggregate child detections across all media rows
      const compiledDetections = [];
      (projectData.media_files || []).forEach(media => {
        if (media.detections) {
          media.detections.forEach(det => {
            compiledDetections.push({
              ...det,
              fileName: media.file_name,
              filePath: media.file_path,
              annotatedPath: media.annotated_path
            });
          });
        }
      });
      setDetections(compiledDetections);

    } catch (err) {
      console.error(err);
      setErrorBanner('Failed to synchronize project asset directories.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleMapPinSelection = async (coordinates) => {
    setSuccessBanner('');
    setErrorBanner('');
    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await fetch(`${API_URL}/projects/${id}/`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          latitude: coordinates.latitude,
          longitude: coordinates.longitude
        })
      });

      if (response.ok) {
        const updatedProject = await response.json();
        setProject(prev => ({
          ...prev,
          latitude: updatedProject.latitude,
          longitude: updatedProject.longitude
        }));
        setSuccessBanner(`Coordinates dropped successfully: ${coordinates.latitude}, ${coordinates.longitude}`);
      } else {
        setErrorBanner('Server rejected coordinate mapping adjustment.');
      }
    } catch (err) {
      console.error(err);
      setErrorBanner('Network error dropping spatial map anchor markers.');
    }
  };

  // File classification mirrors the backend's classify_upload -- used
  // here only to decide whether the frame-rate modal needs to show, since
  // videos and archives (which might contain videos) need an fps setting
  // before extraction.
  const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.m4v', '.mpg', '.mpeg', '.3gp'];
  const ARCHIVE_EXTENSIONS = ['.zip', '.rar'];
  const getFileExt = (filename) => {
    const idx = filename.lastIndexOf('.');
    return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
  };
  const needsFrameRateSetting = (files) =>
    files.some(f => VIDEO_EXTENSIONS.includes(getFileExt(f.name)) || ARCHIVE_EXTENSIONS.includes(getFileExt(f.name)));

  const summarizeUploadResult = (summary) => {
    if (!summary) return 'Upload complete.';
    const parts = [];
    if (summary.images) parts.push(`${summary.images} image${summary.images !== 1 ? 's' : ''}`);
    if (summary.videos) parts.push(`${summary.videos} video${summary.videos !== 1 ? 's' : ''} (${summary.video_frames} frame${summary.video_frames !== 1 ? 's' : ''})`);
    if (summary.archives) parts.push(`${summary.archives} archive${summary.archives !== 1 ? 's' : ''}`);
    if (summary.skipped && summary.skipped.length) parts.push(`${summary.skipped.length} file(s) skipped (unsupported type)`);
    return parts.length ? `Upload complete: ${parts.join(', ')}.` : 'Upload complete.';
  };

  const performUpload = async (files) => {
    const formData = new FormData();
    files.forEach(file => formData.append('file', file));
    formData.append('fps', String(extractionFps));

    setUploadProgress(0);
    setSuccessBanner('');
    setErrorBanner('');

    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const { ok, data } = await uploadWithProgress(
        `${API_URL}/projects/${id}/upload_files/`,
        formData,
        token,
        setUploadProgress
      );

      if (ok && data) {
        let media = data.media || [];
        let summary = data.summary || {};

        // Videos/archives were staged and handed off to a Celery worker
        // (see upload_files) -- keep showing the in-progress indicator
        // until that background work finishes, then merge its results in
        // with whatever ingested synchronously (plain images).
        if (data.task_ids && data.task_ids.length > 0) {
          const polled = await pollTaskStatus(id, data.task_ids, token);
          if (polled) {
            media = media.concat(polled.media || []);
            summary = {
              images: (summary.images || 0) + (polled.summary?.images || 0),
              videos: (summary.videos || 0) + (polled.summary?.videos || 0),
              video_frames: (summary.video_frames || 0) + (polled.summary?.video_frames || 0),
              archives: (summary.archives || 0) + (polled.summary?.archives || 0),
              skipped: [...(summary.skipped || []), ...(polled.summary?.skipped || [])],
              errors: [...(summary.errors || []), ...(polled.summary?.errors || []), ...(polled.task_errors || [])],
            };
          }
        }

        fetchProjectDetails();
        setModelModalMedia(media);
        setShowModelModal(true);
        setSuccessBanner(summarizeUploadResult(summary));
        if (summary.errors && summary.errors.length > 0) {
          setErrorBanner(summary.errors.join(' '));
        }
      } else {
        setErrorBanner((data && data.error) || 'File upload failed. Please try again.');
      }
    } catch (err) {
      setErrorBanner('Connection timeout transmitting asset file(s).');
    } finally {
      setUploadProgress(null);
      setShowFrameRateModal(false);
      setPendingUploadFiles([]);
    }
  };

  const handleFileSelect = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;

    if (needsFrameRateSetting(files)) {
      setPendingUploadFiles(files);
      setShowFrameRateModal(true);
    } else {
      performUpload(files);
    }
  };

  const handleConfirmUploadWithFps = () => {
    performUpload(pendingUploadFiles);
  };

  const openModelModalForPending = () => {
    const pending = mediaFiles.filter(m => m.status === 'pending' || m.status === 'failed');
    setModelModalMedia(pending);
    setShowModelModal(true);
  };

  const handleProcessMedia = async () => {
    setIsProcessingAI(true);
    setSuccessBanner('');
    setErrorBanner('');
    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await fetch(`${API_URL}/projects/${id}/run-ai/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ model: selectedModel })
      });

      const result = await response.json();
      if (response.ok && result.success) {
        let processedCount = 0;
        let failedCount = 0;

        // Inference now runs in Celery workers (see ProcessPendingMediaView)
        // instead of blocking this request -- keep the "Processing…" state
        // up until every queued task actually finishes.
        if (result.task_ids && result.task_ids.length > 0) {
          const polled = await pollTaskStatus(id, result.task_ids, token);
          if (polled) {
            processedCount = polled.processed_count || 0;
            failedCount = polled.failed_count || 0;
          }
        }

        const failedNote = failedCount > 0 ? ` (${failedCount} failed)` : '';
        setSuccessBanner(`AI processing complete — ${processedCount} file(s) processed${failedNote}.`);
        setShowModelModal(false);
        setModelModalMedia([]);
        fetchProjectDetails();
        loadAllDamages();
      } else {
        setErrorBanner('AI processing task pipeline rejected by backend worker nodes.');
      }
    } catch (err) {
      setErrorBanner('Server network execution dropped mid-inference loop.');
    } finally {
      setIsProcessingAI(false);
    }
  };

  const triggerImageAssetDownload = async (fileUrl, customFileName) => {
    try {
      const response = await fetch(fileUrl);
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      
      const downloadAnchor = document.createElement('a');
      downloadAnchor.href = objectUrl;
      downloadAnchor.download = customFileName || 'annotated_rcmed_damage.jpg';
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      
      document.body.removeChild(downloadAnchor);
      window.URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error(err);
      alert('Failed to isolate file payload asset blob.');
    }
  };

  const toggleMediaSelection = (mediaId) => {
    setSelectedMediaIds(prev => {
      const next = new Set(prev);
      if (next.has(mediaId)) next.delete(mediaId);
      else next.add(mediaId);
      return next;
    });
  };

  // "Select All" is scoped per batch folder now rather than the whole
  // gallery, matching the new per-batch organization -- selection itself is
  // still tracked globally (selectedMediaIds), so Download/Delete Selected
  // above the batch list can act across batches at once.
  const isBatchFullySelected = (items) => items.length > 0 && items.every(m => selectedMediaIds.has(m.id));

  const toggleSelectAllInBatch = (items) => {
    const allSelected = isBatchFullySelected(items);
    setSelectedMediaIds(prev => {
      const next = new Set(prev);
      items.forEach(m => allSelected ? next.delete(m.id) : next.add(m.id));
      return next;
    });
  };

  const handleDownloadSelected = async () => {
    const targets = mediaFiles.filter(m => selectedMediaIds.has(m.id) && m.status === 'completed');
    // Triggering several downloads in the same tick makes some browsers
    // block all but the first as a "multiple downloads" popup -- a small
    // stagger between each keeps every one going through.
    for (const media of targets) {
      await triggerImageAssetDownload(media.annotated_path || media.file_path, `annotated_${media.file_name}`);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  };

  const handleConfirmDeleteSelectedMedia = async () => {
    setIsDeletingMedia(true);
    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await fetch(`${API_URL}/projects/${id}/delete-media/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ media_ids: Array.from(selectedMediaIds) })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setMediaFiles(prev => prev.filter(m => !selectedMediaIds.has(m.id)));
        setSelectedMediaIds(new Set());
        setShowDeleteMediaConfirm(false);
        setSuccessBanner(`Deleted ${data.deleted_count} media item(s).`);
      } else {
        setErrorBanner(data.error || 'Failed to delete selected media.');
      }
    } catch (err) {
      console.error(err);
      setErrorBanner('Server connectivity fault while deleting media.');
    } finally {
      setIsDeletingMedia(false);
    }
  };

  const handleConfirmDeleteProject = async () => {
    setIsDeletingProject(true);
    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await fetch(`${API_URL}/projects/${id}/`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        navigate('/projects');
      } else {
        setErrorBanner('Administrative cancellation credentials invalid or rejected.');
        setIsDeletingProject(false);
        setShowDeleteProjectConfirm(false);
      }
    } catch (err) {
      setErrorBanner('Network error dispatching operational project erasure payloads.');
      setIsDeletingProject(false);
      setShowDeleteProjectConfirm(false);
    }
  };

  // ✅ TOGGLE FILTER ATTRIBUTE LINE HANDLERS
  const toggleDamageTypeFilter = (type) => {
    setSelectedDamageTypes(prev => 
      prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
    );
  };

  const selectAllDamageTypes = () => {
    setSelectedDamageTypes(['cracks', 'potholes', 'pumping_depression']);
  };

  // Groups the flat mediaFiles list into one folder per upload submission
  // (upload_batch_id, set once per Upload File click -- see upload_files in
  // views.py), newest first. Media ingested before this field existed has
  // no batch id, so it all lands together under one "Unorganized" group
  // instead of being dropped.
  const mediaBatches = useMemo(() => {
    const groups = new Map();
    mediaFiles.forEach((media) => {
      const key = media.upload_batch_id || '__legacy__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(media);
    });

    const earliestOf = (items) => Math.min(...items.map(m => new Date(m.created_at).getTime()));

    // Numbered in upload order (Batch 1 = earliest) so the number stays
    // meaningful/stable, independent of newest-first display order below.
    const chronological = Array.from(groups.entries()).sort(
      (a, b) => earliestOf(a[1]) - earliestOf(b[1])
    );

    return chronological
      .map(([batchId, items], index) => ({
        batchId,
        items,
        uploaderName: items.find(m => m.uploaded_by_name)?.uploaded_by_name || 'Unknown uploader',
        label: batchId === '__legacy__'
          ? `Unorganized (${items.length} image${items.length === 1 ? '' : 's'}) | uploaded before batch tracking`
          : `[Batch ${index + 1}] (${items.length} image${items.length === 1 ? '' : 's'})`,
        earliestTime: earliestOf(items),
      }))
      .sort((a, b) => b.earliestTime - a.earliestTime);
  }, [mediaFiles]);

  // ✅ REAL-TIME DYNAMIC SUMMARY STATS COMPUTER METRIC DECK
  const filteredMetrics = useMemo(() => {
    // Standardize backend names to evaluate against input tags
    const normalizedDetections = detections.map(d => {
      let mappedType = d.damage_type.toLowerCase();
      if (mappedType === 'crack' || mappedType === 'alligator-crack') mappedType = 'cracks';
      if (mappedType === 'pothole') mappedType = 'potholes';
      if (mappedType === 'pumping' || mappedType === 'depression') mappedType = 'pumping_depression';
      return { ...d, standardizedType: mappedType };
    });

    // 1. Filter out types not selected inside input badges row
    const activeDetections = normalizedDetections.filter(d => selectedDamageTypes.includes(d.standardizedType));

    // 2. Count distinct distribution totals across types
    const counts = { cracks: 0, potholes: 0, pumping_depression: 0 };
    activeDetections.forEach(d => {
      if (counts.hasOwnProperty(d.standardizedType)) {
        counts[d.standardizedType]++;
      }
    });

    const imagesCount = mediaFiles.length;
    const totalDistresses = activeDetections.length;
    const density = imagesCount > 0 ? (totalDistresses / imagesCount).toFixed(1) : '0.0';

    // Highlight dominant distress category string smoothly
    let primaryDistress = 'None';
    let maxCount = 0;
    Object.entries(counts).forEach(([key, val]) => {
      if (val > maxCount) {
        maxCount = val;
        if (key === 'cracks') primaryDistress = 'Cracks';
        if (key === 'potholes') primaryDistress = 'Potholes';
        if (key === 'pumping_depression') primaryDistress = 'Pumping & Depression';
      }
    });

    // 3. Format complete layout block matching standard Recharts schemas
    const chartData = [
      { name: 'cracks', occurrences: counts.cracks },
      { name: 'potholes', occurrences: counts.potholes },
      { name: 'pumping_depression', occurrences: counts.pumping_depression }
    ].filter(item => selectedDamageTypes.includes(item.name));

    return {
      imagesCount,
      totalDistresses,
      density,
      primaryDistress,
      tableData: Object.entries(counts).map(([type, value]) => ({ type, value })),
      chartData
    };
  }, [detections, mediaFiles, selectedDamageTypes]);

  if (isLoading && !project) return <LoadingSpinner message="Synchronizing core asset workspace modules..." />;

  // Every RoadDamage in a project shares that project's own lat/lng (there's
  // no per-photo GPS data, see media_processing.py) -- so this map used to
  // just plot one fake "minor" pin instead of the real detections, which is
  // why severity never looked right here. Plot the actual damages now (with
  // their real severities), falling back to a plain location pin only when
  // the project has no processed detections yet.
  const projectDamages = allDamages.filter((damage) => damage.project === project?.id);

  const mapPlotArray = projectDamages.length > 0
    ? projectDamages
    : (project?.latitude && project?.longitude ? [{
        id: project.id,
        latitude: project.latitude,
        longitude: project.longitude,
        damage_type_display: "Project Workspace Node Focus Target",
        road_name: project.location || "Custom Asset Path",
        severity: "minor"
      }] : []);

  return (
    <div className="project-detail-layout">
      <Header />
      
      <main className="project-detail-workspace">
        <div className="workspace-toolbar">
          <button className="back-btn" onClick={() => navigate('/projects')}>
            ← Back to All Projects
          </button>
        </div>

        {successBanner && <div className="banner success-banner-row">✓ {successBanner}</div>}
        {errorBanner && <div className="banner error-banner-row">⚠ {errorBanner}</div>}

        {/* Static Header Metadata Box Block */}
        <div className="metadata-deck-grid">
          <div className="meta-left-panel">
            <div className="title-icon-row">
              <span className="folder-glyph">📂</span>
              <h1 className="project-title">{project?.name || 'Test1'}</h1>
            </div>
            <div className="details-attribute-list">
              <p><strong>Location:</strong> {project?.street_address ? `${project.street_address}, ${project.city}, ${project.region}` : 'Ilocos Sur St. Brgy. Bagong Bantay, Quezon City, NCR'}</p>
              <p>
                <strong>Coordinates:</strong> {project?.latitude && project?.longitude ? 
                  `${parseFloat(project.latitude).toFixed(4)}, ${parseFloat(project.longitude).toFixed(4)}` : 
                  <span className="coord-placeholder-text">Missing location parameters. Click map layout view to assign coordinates.</span>
                }
              </p>
              <p><strong>Created By:</strong> {project?.user_name || 'Chad Maddela'} on {project?.created_at ? new Date(project.created_at).toLocaleDateString() : '2026-05-17'}</p>
            </div>
          </div>

          <div className="meta-right-panel-actions">
            <label className={`upload-action-btn-label ${uploadProgress !== null ? 'is-disabled' : ''}`}>
              ⬆ Upload File
              <input
                type="file"
                onChange={handleFileSelect}
                style={{ display: 'none' }}
                accept="image/*,video/*,.zip,.rar"
                multiple
                disabled={uploadProgress !== null}
              />
            </label>
            <p className="upload-hint-text">Photos, videos, or a .zip/.rar</p>
            {uploadProgress !== null && (
              <div className="upload-progress-row">
                <div className="upload-progress-track">
                  <div className="upload-progress-fill" style={{ width: `${uploadProgress}%` }} />
                </div>
                <span className="upload-progress-pct">{uploadProgress}%</span>
              </div>
            )}
            {checkIfUserIsAdmin() && (
              <button className="delete-action-btn" onClick={() => setShowDeleteProjectConfirm(true)}>
                🗑 Delete Project
              </button>
            )}
          </div>
        </div>

        {/* Global Satellite Map Frame - Pinned Pinned at Top Window */}
        <div className="workspace-card-block map-block-wrapper">
          <h3>Geospatial Node Mappings</h3>
          <div className="map-inner-containment-box">
            <MapContainer damages={mapPlotArray} onMapClick={handleMapPinSelection} allowFullscreen allowPrint />
          </div>
        </div>

        {/* HORIZONTAL TAB NAVIGATION ROW HEADER */}
        <div className="workspace-horizontal-tab-bar">
          <button
            className={`nav-tab-btn ${activeTab === 'gallery' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('gallery')}
          >
            📷 Media Gallery
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'detections' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('detections')}
          >
            🌐 AI Detections
          </button>
        </div>

        {/* ACTIVE TAB CONTROL VIEWPORT RENDERING SLOTS */}
        <div className="tab-content-viewport-box">
          
          {/* TAB 1: MEDIA GALLERY WORKSPACE */}
          {activeTab === 'gallery' && (
            <div className="tab-pane-content animate-fade-in">
              <div className="gallery-filter-toolbar-row">
                <label className="checkbox-filter-ui-label">
                  <input
                    type="checkbox"
                    checked={showAIDetections}
                    onChange={(e) => setShowAIDetections(e.target.checked)}
                  />
                  <span className="search-mag-icon">🔍</span> Show AI Detections
                </label>
                <span className="help-question-glyph-circle" title="Toggle visibility of model diagnostic overlay colors">?</span>
                {mediaFiles.some(m => m.status === 'pending' || m.status === 'failed') && (
                  <button className="process-pending-btn" onClick={openModelModalForPending}>
                    ▶ Process Pending Media
                  </button>
                )}
              </div>

              {mediaFiles.length === 0 ? (
                <div className="empty-state-notice-box">
                  No media yet — click <strong>⬆ Upload File</strong> above to add files.
                </div>
              ) : (
                <>
                  {selectedMediaIds.size > 0 && (
                    <div className="batch-action-select-all-line gallery-global-selection-bar">
                      <span className="batch-selection-count">{selectedMediaIds.size} selected</span>
                      <div className="batch-selection-actions">
                        <button type="button" className="btn-asset-download-trigger" onClick={handleDownloadSelected}>
                          💾 Download Selected
                        </button>
                        {checkIfUserIsAdmin() && (
                          <button type="button" className="delete-action-btn" onClick={() => setShowDeleteMediaConfirm(true)}>
                            🗑 Delete Selected
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* One folder per upload submission -- see mediaBatches above
                      -- instead of every file from every upload lumped into a
                      single list, and each folder shows who uploaded it. */}
                  {mediaBatches.map(({ batchId, items, label, uploaderName }) => {
                    const isOpen = !closedBatchIds.has(batchId);
                    return (
                      <div key={batchId} className="accordion-batch-container">
                        <div className="accordion-header-toggle-bar" onClick={() => toggleBatchOpen(batchId)}>
                          <span className={`chevron-indicator-icon ${isOpen ? 'chevron-rotated' : ''}`}>›</span>
                          <span className="yellow-folder-mini-glyph">📁</span>
                          <span className="batch-title-text">{label} | {uploaderName}</span>
                        </div>

                        {isOpen && (
                          <div className="accordion-body-grid-canvas">
                            <div className="batch-action-select-all-line">
                              <label className="select-all-stub-label">
                                <input
                                  type="checkbox"
                                  checked={isBatchFullySelected(items)}
                                  onChange={() => toggleSelectAllInBatch(items)}
                                /> Select All
                              </label>
                            </div>

                            <div className="media-thumbnail-grid">
                              {items.map((media) => (
                                <div key={media.id} className={`media-asset-card ${selectedMediaIds.has(media.id) ? 'media-asset-card--selected' : ''}`}>
                                  <label className="media-select-checkbox-overlay">
                                    <input
                                      type="checkbox"
                                      checked={selectedMediaIds.has(media.id)}
                                      onChange={() => toggleMediaSelection(media.id)}
                                    />
                                  </label>
                                  <span className="asset-card-filename-header-label">{media.file_name}</span>
                                  <div className="image-wrapper-relative-canvas">
                                    <img
                                      src={showAIDetections && media.annotated_path ? media.annotated_path : media.file_path}
                                      alt={media.file_name}
                                      className="asset-preview-image"
                                    />
                                  </div>
                                  <div className="asset-metadata-footer">
                                    <div className="asset-text-lines">
                                      <span className={`status-tag tag-${media.status}`}>{media.status}</span>
                                    </div>
                                    {media.status === 'completed' && (
                                      <button
                                        className="btn-asset-download-trigger"
                                        onClick={() => triggerImageAssetDownload(media.annotated_path || media.file_path, `annotated_${media.file_name}`)}
                                      >
                                        💾 Download
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* ✅ TAB 2: REAL AI DETECTIONS ANALYTICS VIEWPORTS (Matches Screenshots 1 & 2) */}
          {activeTab === 'detections' && (
            <div className="tab-pane-content animate-fade-in dashboard-analytics-tab-viewport">
              
              {/* Filter Row Block Selection Headers */}
              <div className="dropdown-filter-selection-wrapper">
                <div className="filter-headline-icon-row">
                  <span className="search-mag-icon">🔍</span> Filter by Damage Type
                  <span className="help-question-glyph-circle" title="Select asset conditions to plot statistics graphs">?</span>
                </div>
                
                {/* Multi-Select Custom Form Control Trigger */}
                <div className="multi-select-custom-dropdown-bar" onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}>
                  <div className="active-badges-inline-flex">
                    {selectedDamageTypes.map(type => (
                      <span key={type} className="chip-badge-item" onClick={(e) => { e.stopPropagation(); toggleDamageTypeFilter(type); }}>
                        {type} <strong className="close-chip-x">×</strong>
                      </span>
                    ))}
                    {selectedDamageTypes.length === 0 && <span className="choose-opts-placeholder">Choose options</span>}
                  </div>
                  <span className="dropdown-chevron-carat-arrow">▼</span>
                </div>

                {/* Opened Dropdown Options Drawer Floating Menu list */}
                {isFilterDropdownOpen && (
                  <div className="dropdown-floating-drawer-options-list">
                    <div className="dropdown-option-row select-all-action-row" onClick={selectAllDamageTypes}>Select all</div>
                    <div className={`dropdown-option-row ${selectedDamageTypes.includes('cracks') ? 'row-checked' : ''}`} onClick={() => toggleDamageTypeFilter('cracks')}>cracks</div>
                    <div className={`dropdown-option-row ${selectedDamageTypes.includes('potholes') ? 'row-checked' : ''}`} onClick={() => toggleDamageTypeFilter('potholes')}>potholes</div>
                    <div className={`dropdown-option-row ${selectedDamageTypes.includes('pumping_depression') ? 'row-checked' : ''}`} onClick={() => toggleDamageTypeFilter('pumping_depression')}>pumping_depression</div>
                  </div>
                )}
              </div>

              {/* Sub-header Title Line */}
              <h2 className="section-upload-breakdown-title">Detections by Upload</h2>

              {/* Combined Chart Matrix Deck Container Panel */}
              <div className="workspace-card-block accordion-batch-container analytics-split-grid-block">
                
                {/* Card Top Title Accordion Strip bar */}
                <div className="accordion-header-toggle-bar chart-batch-strip">
                  <span className="chevron-indicator-icon chevron-rotated">›</span>
                  <span className="yellow-folder-mini-glyph">📁</span>
                  <span className="batch-title-text">[Batch {project?.id || '1778209782'}] ({mediaFiles.length} images)</span>
                </div>

                <div className="analytics-split-body-flex-row">
                  {/* Left Side: Occurrences Data Grid Table */}
                  <div className="analytics-table-pane-box">
                    <table className="detections-data-table simple-analytics-table">
                      <thead>
                        <tr>
                          <th>Distress Type</th>
                          <th>Occurrences</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMetrics.tableData.filter(row => selectedDamageTypes.includes(row.type)).map(row => (
                          <tr key={row.type}>
                            <td className="row-type-label-text">{row.type}</td>
                            <td className="row-occurrence-count-weight">{row.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Right Side: Recharts Distribution Bar Chart Graph canvas */}
                  <div className="analytics-chart-pane-canvas-frame">
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={filteredMetrics.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                        <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} />
                        <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={[0, 'dataMax + 2']} />
                        <Tooltip cursor={{ fill: 'rgba(0,0,0,0.02)' }} />
                        <Bar dataKey="occurrences" fill="#0066cc" radius={[2, 2, 0, 0]} barSize={55} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* ✅ COMPACT PROJECT SUMMARY METRICS SUB-DECK CARD PANEL (Matches Screenshot 3) */}
              <div className="workspace-card-block project-summary-metrics-deck-panel-wrapper">
                <div className="summary-deck-title-row-headline">
                  <span className="bar-chart-mini-emoji-glyph">📊</span> Project Summary
                </div>
                
                <div className="metrics-summary-horizontal-cards-row-grid">
                  <div className="mini-metric-stat-box">
                    <span className="stat-label-card-txt">Images Analyzed</span>
                    <span className="stat-giant-numeric-display">{filteredMetrics.imagesCount}</span>
                  </div>
                  <div className="mini-metric-stat-box">
                    <span className="stat-label-card-txt">Total Distresses</span>
                    <span className="stat-giant-numeric-display">{filteredMetrics.totalDistresses}</span>
                  </div>
                  <div className="mini-metric-stat-box">
                    <span className="stat-label-card-txt">Distress Density</span>
                    <span className="stat-giant-numeric-display">{filteredMetrics.density} <span className="per-img-subtext">per img</span></span>
                  </div>
                  <div className="mini-metric-stat-box">
                    <span className="stat-label-card-txt">Primary Distress</span>
                    <span className="stat-giant-numeric-display textual-display">{filteredMetrics.primaryDistress}</span>
                  </div>
                </div>
              </div>

            </div>
          )}

        </div>
      </main>

      {showFrameRateModal && (
        <div
          className="modal-overlay-backdrop"
          onClick={() => uploadProgress === null && setShowFrameRateModal(false)}
        >
          <div className="modal-content-box" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title-heading">🎬 Frame Extraction Rate</h3>
            <p className="modal-helper-text">
              Your selection includes video or archive content. Frames are extracted at the chosen rate and added to the gallery as pending. You'll pick a model to process everything once extraction finishes.
            </p>

            <div className="modal-form-group">
              <label>Selected Files ({pendingUploadFiles.length})</label>
              <ul className="pending-upload-file-list">
                {pendingUploadFiles.map((f, i) => (
                  <li key={i}>{f.name}</li>
                ))}
              </ul>
            </div>

            <div className="modal-form-group">
              <label>Extraction Rate: {extractionFps} FPS</label>
              <input
                type="range"
                min="0.5"
                max="5"
                step="0.5"
                value={extractionFps}
                onChange={(e) => setExtractionFps(parseFloat(e.target.value))}
                disabled={uploadProgress !== null}
              />
            </div>

            {uploadProgress !== null && (
              uploadProgress < 100 ? (
                <div className="modal-progress-group">
                  <div className="upload-progress-row">
                    <div className="upload-progress-track">
                      <div className="upload-progress-fill" style={{ width: `${uploadProgress}%` }} />
                    </div>
                    <span className="upload-progress-pct">{uploadProgress}%</span>
                  </div>
                </div>
              ) : (
                <div className="modal-progress-group">
                  <div className="indeterminate-progress-track">
                    <div className="indeterminate-progress-fill" />
                  </div>
                  <span className="modal-progress-label">Processing in background… this can take a while for large videos/archives</span>
                </div>
              )
            )}

            <div className="modal-action-row">
              <button
                className="btn-modal-cancel"
                onClick={() => setShowFrameRateModal(false)}
                disabled={uploadProgress !== null}
              >
                Cancel
              </button>
              <button
                className="btn-modal-confirm"
                onClick={handleConfirmUploadWithFps}
                disabled={pendingUploadFiles.length === 0 || uploadProgress !== null}
              >
                {uploadProgress !== null ? 'Uploading…' : '⬆ Upload & Extract'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showModelModal && (
        <div
          className="modal-overlay-backdrop"
          onClick={() => !isProcessingAI && setShowModelModal(false)}
        >
          <div className="modal-content-box modal-content-box-wide" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title-heading">Choose Model</h3>
            <p className="modal-helper-text">
              {modelModalMedia.length} file{modelModalMedia.length === 1 ? '' : 's'} ready to process. Pick a model to run against them.
            </p>

            {modelModalMedia.length > 0 && (
              <div className="model-modal-thumb-grid">
                {modelModalMedia.map((media) => (
                  <div key={media.id} className="model-modal-thumb-card">
                    <img src={media.file_path} alt={media.file_name} className="model-modal-thumb-img" />
                    <span className="model-modal-thumb-name">{media.file_name}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="modal-form-group">
              <label htmlFor="modelModalSelector">Model Architecture Selection</label>
              <select
                id="modelModalSelector"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                disabled={isProcessingAI}
                className="form-input-selector"
              >
                <option value="YOLOv11 - Road Damage (Detection)">YOLOv11 - Road Damage (Detection)</option>
                <option value="YOLOv8seg - Road Damage (Segmentation)">YOLOv8seg - Road Damage (Segmentation)</option>
                <option value="YOLOv11m - Road Damage (Detection)">YOLOv11m - Road Damage (Detection)</option>
                <option value="YOLO26 - Road Damage (Detection)">YOLO26 - Road Damage (Detection)</option>
                <option value="YOLO26seg - Road Damage (Segmentation)">YOLO26seg - Road Damage (Segmentation)</option>
              </select>
            </div>

            {isProcessingAI && (
              <div className="modal-progress-group">
                <div className="indeterminate-progress-track">
                  <div className="indeterminate-progress-fill" />
                </div>
                <span className="modal-progress-label">Processing images…</span>
              </div>
            )}

            <div className="modal-action-row">
              <button
                className="btn-modal-cancel"
                onClick={() => setShowModelModal(false)}
                disabled={isProcessingAI}
              >
                Cancel
              </button>
              <Button
                variant="primary"
                size="medium"
                onClick={handleProcessMedia}
                disabled={isProcessingAI || modelModalMedia.length === 0}
              >
                {isProcessingAI ? 'Processing…' : '▶ Run AI Model'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={showDeleteProjectConfirm}
        title="Delete Project"
        message="Are you completely sure you want to delete this project directory? This removes all its media and AI detections too."
        confirmLabel="Delete"
        onConfirm={handleConfirmDeleteProject}
        onCancel={() => setShowDeleteProjectConfirm(false)}
        isProcessing={isDeletingProject}
        danger
      />

      <ConfirmModal
        isOpen={showDeleteMediaConfirm}
        title="Delete Selected Media"
        message={`Delete ${selectedMediaIds.size} selected media item(s)? This also removes their AI detections.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDeleteSelectedMedia}
        onCancel={() => setShowDeleteMediaConfirm(false)}
        isProcessing={isDeletingMedia}
        danger
      />
    </div>
  );
};

export default ProjectDetailsPage;