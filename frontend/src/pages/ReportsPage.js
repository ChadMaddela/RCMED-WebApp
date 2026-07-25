// src/pages/ReportsPage.js
import React, { useState, useEffect } from 'react';
import Header from '../components/layout/Header';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import MultiSelectDropdown from '../components/reports/ReportFilters';
import { reportService } from '../services/reportService';
import { useAuth } from '../context/AuthContext';
import { fetchWithAuth } from '../utils/fetchInterceptor';
import ConfirmModal from '../components/common/ConfirmModal';
import ReportPreviewModal from '../components/reports/ReportPreview';
import './ReportsPage.css';

const DAMAGE_CATEGORY_OPTIONS = [
  { value: 'cracks', label: 'Cracks' },
  { value: 'alligator_cracks', label: 'Alligator Cracks' },
  { value: 'pothole', label: 'Pothole' },
  { value: 'pumping_depression', label: 'Pumping and Depression' },
];

// Maps a UI-level category onto the underlying RoadDamage.damage_type
// values -- "Pumping and Depression" covers two DB values since the YOLO
// models can't tell them apart (see ai/damage_types.py normalization).
const DAMAGE_CATEGORY_TO_DB_TYPES = {
  cracks: ['crack'],
  alligator_cracks: ['alligator-crack'],
  pothole: ['pothole'],
  pumping_depression: ['pumping', 'depression'],
};

const SEVERITY_OPTIONS = [
  { value: 'minor', label: 'Minor' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'severe', label: 'Severe' },
];

const ReportsPage = () => {
  const { checkIfUserIsAdmin } = useAuth();
  const [exportHistory, setExportHistory] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [previewContent, setPreviewContent] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [downloadTarget, setDownloadTarget] = useState(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [viewTarget, setViewTarget] = useState(null);
  const [projects, setProjects] = useState([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);

  const [reportForm, setReportForm] = useState({
    format: 'pdf',
    dateFrom: '',
    dateTo: '',
  });

  const [selectedDamageCategories, setSelectedDamageCategories] = useState(
    DAMAGE_CATEGORY_OPTIONS.map(o => o.value)
  );
  const [selectedSeverities, setSelectedSeverities] = useState(
    SEVERITY_OPTIONS.map(o => o.value)
  );
  // Deliberately starts empty (unlike Damage Category/Severity, which default
  // to "all") -- project selection and the date range are both required
  // before a report can be generated, so leaving these blank forces an
  // explicit choice instead of silently reporting on every project.
  const [selectedProjects, setSelectedProjects] = useState([]);

  const projectOptions = projects.map(p => ({ value: p.id, label: p.name }));

  const missingFilters = [];
  if (selectedProjects.length === 0) missingFilters.push('at least one Project');
  if (!reportForm.dateFrom || !reportForm.dateTo) missingFilters.push('a Date range (From and To)');
  if (selectedDamageCategories.length === 0) missingFilters.push('one Damage Category');
  if (selectedSeverities.length === 0) missingFilters.push('one Severity Level');

  const filtersAreFilled = missingFilters.length === 0;

  useEffect(() => {
    fetchExportHistory();
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    try {
      setIsLoadingProjects(true);
      const response = await fetchWithAuth('/projects/', { method: 'GET' });
      if (response.ok) {
        const data = await response.json();
        setProjects(data || []);
      }
    } catch (error) {
      console.error('Error fetching project list for report filter:', error);
    } finally {
      setIsLoadingProjects(false);
    }
  };

  const fetchExportHistory = async () => {
    try {
      setIsLoadingHistory(true);
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await reportService.getReportHistory(token);
      if (response.success) {
        setExportHistory(response.reports || []);
      }
    } catch (error) {
      console.error('Error fetching national audit report history strings:', error);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setReportForm(prev => ({ ...prev, [name]: value }));
  };

  const handleGenerateReport = async (event) => {
    event.preventDefault();
    if (!filtersAreFilled) return;
    try {
      setIsProcessing(true);
      const token = localStorage.getItem('dpwh_rcmed_token');

      const damageTypes = selectedDamageCategories.flatMap(
        cat => DAMAGE_CATEGORY_TO_DB_TYPES[cat] || []
      );

      const payload = {
        format: reportForm.format,
        filters: {
          date_from: reportForm.dateFrom || null,
          date_to: reportForm.dateTo || null,
          damage_types: damageTypes,
          severities: selectedSeverities,
          project_ids: selectedProjects,
        }
      };

      const response = await reportService.generateReport(token, payload);
      if (response.success) {
        setPreviewContent(response.report);
        fetchExportHistory();
      } else {
        alert(response.error || 'Report payload criteria compilation rejected by server.');
      }
    } catch (error) {
      console.error('Async report rendering execution exception fault:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!deleteTarget) return;
    const reportId = deleteTarget.id;
    setDeletingId(reportId);
    try {
      const token = localStorage.getItem('dpwh_rcmed_token');
      const response = await reportService.deleteReport(token, reportId);
      if (response.success) {
        setExportHistory(prev => prev.filter(r => r.id !== reportId));
        setDeleteTarget(null);
      } else {
        alert(response.error || 'Failed to delete report.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmDownload = async () => {
    if (!downloadTarget?.file_url) return;
    setIsDownloading(true);
    try {
      const response = await fetch(downloadTarget.file_url);
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);

      const downloadAnchor = document.createElement('a');
      downloadAnchor.href = objectUrl;
      downloadAnchor.download = `${downloadTarget.title}.${downloadTarget.format}`;
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      document.body.removeChild(downloadAnchor);
      window.URL.revokeObjectURL(objectUrl);

      setDownloadTarget(null);
    } catch (err) {
      alert('Failed to download file.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="page-layout">
      <Header />

      <div className="page-content">
        <div className="page-container reports-view-container">
          <h1 className="page-title">Generate Reports</h1>

          <form onSubmit={handleGenerateReport} className="report-generation-form">

            {/* Filters */}
            <div className="reports-section">
              <h2 className="section-title">Filters</h2>
              <div className="optimized-filters-grid">

                <div className="filter-group-full-width">
                  <MultiSelectDropdown
                    label={`Project${isLoadingProjects ? ' (loading...)' : ''}`}
                    options={projectOptions}
                    selected={selectedProjects}
                    onChange={setSelectedProjects}
                  />
                </div>

                <div className="filter-group date-filter-group-full">
                  <div className="fluid-date-inputs-wrapper">
                    <div className="date-field">
                      <label className="filter-label">From</label>
                      <input
                        type="date"
                        name="dateFrom"
                        className="form-input date-input-node"
                        value={reportForm.dateFrom}
                        onChange={handleInputChange}
                      />
                    </div>
                    <div className="date-field">
                      <label className="filter-label">To</label>
                      <input
                        type="date"
                        name="dateTo"
                        className="form-input date-input-node"
                        value={reportForm.dateTo}
                        onChange={handleInputChange}
                      />
                    </div>
                  </div>
                </div>

                <MultiSelectDropdown
                  label="Damage Category"
                  options={DAMAGE_CATEGORY_OPTIONS}
                  selected={selectedDamageCategories}
                  onChange={setSelectedDamageCategories}
                />

                <MultiSelectDropdown
                  label="Severity Level"
                  options={SEVERITY_OPTIONS}
                  selected={selectedSeverities}
                  onChange={setSelectedSeverities}
                />

              </div>
            </div>

            {/* Export Format */}
            <div className="reports-section">
              <h2 className="section-title">Export Format</h2>
              <div className="fluid-format-options-container">
                <label className="format-option-item">
                  <input type="radio" name="format" value="pdf" checked={reportForm.format === 'pdf'} onChange={handleInputChange} className="radio-dot-node" />
                  <span className="radio-label-string">Portable PDF Archive (.pdf)</span>
                </label>
                <label className="format-option-item">
                  <input type="radio" name="format" value="excel" checked={reportForm.format === 'excel'} onChange={handleInputChange} className="radio-dot-node" />
                  <span className="radio-label-string">Excel Spreadsheet (.xlsx)</span>
                </label>
                <label className="format-option-item">
                  <input type="radio" name="format" value="csv" checked={reportForm.format === 'csv'} onChange={handleInputChange} className="radio-dot-node" />
                  <span className="radio-label-string">Comma Separated Table (.csv)</span>
                </label>
              </div>
            </div>

            {/* Dispatch Build Request */}
            <div className="generate-submit-btn-row">
              <Button
                type="submit"
                variant="primary"
                size="large"
                disabled={isProcessing || !filtersAreFilled}
                fullWidth
              >
                {isProcessing ? 'Processing...' : 'Generate'}
              </Button>
              {!filtersAreFilled && (
                <p className="generate-btn-hint">Select {missingFilters.join(', ')} to generate a report.</p>
              )}
            </div>
          </form>

          {/* Status */}
          <div className="reports-section">
            <h2 className="section-title">Status</h2>
            <div className="report-preview-box">
              {previewContent ? (
                <div className="preview-success-payload">
                  <h4 className="preview-success-title">✓ Report Document Generation Order Complete</h4>
                  <p className="preview-meta-line"><strong>Generated Title:</strong> {previewContent.title}</p>
                  <p className="preview-meta-line">Current Processing Status Flag: <span className="status-badge-inline-text">{previewContent.status}</span></p>
                </div>
              ) : (
                <p className="preview-placeholder-text">
                  No active document queue. Fill forms to render summaries.
                </p>
              )}
            </div>
          </div>

          {/* History */}
          <div className="reports-section">
            <h2 className="section-title">History</h2>
            <div className="export-history-list-wrapper">
              {isLoadingHistory ? (
                <div className="spinner-center-pad">
                  <LoadingSpinner size="medium" message="Interrogating historical document build logs..." />
                </div>
              ) : exportHistory.length === 0 ? (
                <p className="empty-history-text">
                  No historical report parameters exist inside this server environment profile registry.
                </p>
              ) : (
                exportHistory.map(report => (
                  <div key={report.id} className="export-history-row-item">
                    <div className="export-item-meta-details">
                      <span className="export-file-title-string">{report.title}.{report.format}</span>
                      <span className="export-file-timestamp-string">
                        Requested: {new Date(report.createdAt).toLocaleString()} {report.file_size ? `| Size: ${(report.file_size / 1024).toFixed(1)} KB` : ''}
                      </span>
                    </div>
                    <div className="export-item-action-trigger">
                      {report.file_url ? (
                        <>
                          <button
                            type="button"
                            className="report-view-btn"
                            onClick={() => setViewTarget(report)}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="report-download-anchor-btn"
                            onClick={() => setDownloadTarget(report)}
                          >
                            Download
                          </button>
                        </>
                      ) : (
                        <span className="report-processing-badge-label">⚙️ {report.status}</span>
                      )}
                      {checkIfUserIsAdmin() && (
                        <button
                          type="button"
                          className="report-delete-text-btn"
                          onClick={() => setDeleteTarget(report)}
                          disabled={deletingId === report.id}
                        >
                          {deletingId === report.id ? 'Deleting…' : 'Delete'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {downloadTarget && (
        <div
          className="dl-modal-overlay"
          onClick={() => !isDownloading && setDownloadTarget(null)}
        >
          <div className="dl-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 className="dl-modal-title">⬇ Download Report</h3>
            <div className="dl-modal-body">
              <p className="dl-modal-line"><strong>File:</strong> {downloadTarget.title}.{downloadTarget.format}</p>
              {downloadTarget.file_size && (
                <p className="dl-modal-line"><strong>Size:</strong> {(downloadTarget.file_size / 1024).toFixed(1)} KB</p>
              )}
              <p className="dl-modal-line"><strong>Generated:</strong> {new Date(downloadTarget.createdAt).toLocaleString()}</p>
            </div>
            <div className="dl-modal-actions">
              <button
                type="button"
                className="btn-modal-cancel"
                onClick={() => setDownloadTarget(null)}
                disabled={isDownloading}
              >
                Cancel
              </button>
              <Button
                variant="primary"
                size="medium"
                onClick={handleConfirmDownload}
                disabled={isDownloading}
              >
                {isDownloading ? 'Downloading…' : '⬇ Download'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Delete Report"
        message={deleteTarget ? `Delete "${deleteTarget.title}.${deleteTarget.format}"? This cannot be undone.` : ''}
        confirmLabel="Delete"
        onConfirm={handleConfirmDeleteReport}
        onCancel={() => setDeleteTarget(null)}
        isProcessing={deletingId === deleteTarget?.id}
        danger
      />

      <ReportPreviewModal report={viewTarget} onClose={() => setViewTarget(null)} />
    </div>
  );
};

export default ReportsPage;
