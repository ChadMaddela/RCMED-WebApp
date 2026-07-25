// src/components/reports/ReportPreview.js
// "View" modal for the Reports history -- lets you look at a report's
// contents without downloading it. PDFs render natively via <iframe>;
// CSV/Excel get parsed client-side and shown as a table.
import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import './ReportPreview.css';

// Minimal CSV parser handling quoted fields with embedded commas -- good
// enough for our own generated CSVs (report_generation.py's csv.writer output).
function parseCsv(text) {
  const rows = [];
  const lines = text.split(/\r\n|\n/).filter(l => l.length > 0);
  for (const line of lines) {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { cur += ch; }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cells.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
}

const ReportPreviewModal = ({ report, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tableRows, setTableRows] = useState(null);

  useEffect(() => {
    if (!report) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError('');
      setTableRows(null);
      try {
        if (report.format === 'pdf') {
          setLoading(false);
          return;
        }

        const response = await fetch(report.file_url);
        if (!response.ok) throw new Error('Failed to fetch file');

        if (report.format === 'csv') {
          const text = await response.text();
          if (!cancelled) setTableRows(parseCsv(text));
        } else if (report.format === 'excel') {
          const buf = await response.arrayBuffer();
          const workbook = XLSX.read(buf, { type: 'array' });
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
          if (!cancelled) setTableRows(rows);
        }
      } catch (err) {
        console.error('Report preview load error:', err);
        if (!cancelled) setError('Could not load a preview for this file.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [report]);

  if (!report) return null;

  // Excel report_generation.py layout: row 1 title, row 2 generated-at, row 3
  // blank, row 4 header -- skip the preamble so the preview starts at the table.
  const displayRows = report.format === 'excel' && tableRows ? tableRows.slice(3) : tableRows;

  return (
    <div className="report-preview-overlay" onClick={onClose}>
      <div className="report-preview-box" onClick={(e) => e.stopPropagation()}>
        <div className="report-preview-header">
          <h3 className="report-preview-title">{report.title}.{report.format}</h3>
          <button type="button" className="report-preview-close-btn" onClick={onClose} title="Close">✕</button>
        </div>

        <div className="report-preview-body">
          {loading && <p className="report-preview-status-text">Loading preview…</p>}
          {!loading && error && <p className="report-preview-status-text report-preview-error-text">{error}</p>}

          {!loading && !error && report.format === 'pdf' && (
            <iframe
              src={report.file_url}
              title="Report preview"
              className="report-preview-iframe"
            />
          )}

          {!loading && !error && displayRows && (
            <div className="report-preview-table-wrapper">
              <table className="report-preview-table">
                <thead>
                  <tr>
                    {displayRows[0]?.map((cell, i) => <th key={i}>{cell}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {displayRows.slice(1).map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => <td key={ci}>{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReportPreviewModal;
