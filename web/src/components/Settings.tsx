import React, { useState } from 'react';

interface SettingsProps {
  // Common Settings props
  // Add any common settings props here
  
  // Ingestion Queue props
  jobs: any[];
  jobsLoading: boolean;
  jobsError: string | null;
  jobsPage: number;
  jobsTotalPages: number;
  paginatedJobs: any[];
  onJobsRefresh: () => void;
  onJobsPageChange: (page: number) => void;
  getJobStatusMeta: (status: string) => any;
}

const Settings: React.FC<SettingsProps> = ({
  jobs,
  jobsLoading,
  jobsError,
  jobsPage,
  jobsTotalPages,
  paginatedJobs,
  onJobsRefresh,
  onJobsPageChange,
  getJobStatusMeta,
}) => {
  const [activeTab, setActiveTab] = useState<'common' | 'ingestion'>('common');

  return (
    <div className="settings-page">
      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab ${activeTab === 'common' ? 'settings-tab--active' : ''}`}
          onClick={() => setActiveTab('common')}
        >
          Common Settings
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'ingestion' ? 'settings-tab--active' : ''}`}
          onClick={() => setActiveTab('ingestion')}
        >
          Ingestion Queue
        </button>
      </div>

      <div className="settings-content">
        {activeTab === 'common' && (
          <div className="settings-tab-content">
            <section className="section">
              <h2 className="section__title">Common Settings</h2>
              <div className="settings-form">
                <p className="muted">Common settings will be available here.</p>
                {/* Add common settings form fields here */}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'ingestion' && (
          <div className="settings-tab-content">
            <section className="section">
              <div className="jobs__header">
                <h2 className="section__title">Ingestion Queue</h2>
                <button type="button" className="ghost-button" onClick={onJobsRefresh}>
                  Refresh
                </button>
              </div>
              {jobsLoading && <p className="muted">Loading…</p>}
              {jobsError && <p className="notice notice--error">{jobsError}</p>}
              {!jobsLoading && jobs.length === 0 && !jobsError && <p className="muted">No recent jobs.</p>}
              <ul className="jobs__list">
                {paginatedJobs.map((job) => {
                  const meta = getJobStatusMeta(job.status);
                  return (
                    <li key={job.id}>
                      <div className="jobs__details">
                        <strong>{job.trackTitle ?? `Track #${job.trackId ?? '—'}`}</strong>
                        <small>{job.type} · {new Date(job.updatedAt).toLocaleString()}</small>
                      </div>
                      <div className={`jobs__progress jobs__progress--${meta.tone}`}>
                        <div
                          className="jobs__progress-track"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={meta.progress}
                        >
                          <div className="jobs__progress-fill" style={{ width: `${meta.progress}%` }} />
                        </div>
                        <div className="jobs__progress-text">
                          <span>{meta.label}</span>
                          {job.errMsg && <span className="jobs__progress-error">{job.errMsg}</span>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {jobsTotalPages > 1 && (
                <footer className="jobs__pagination">
                  <button type="button" onClick={() => onJobsPageChange(Math.max(1, jobsPage - 1))} disabled={jobsPage === 1}>
                    Previous
                  </button>
                  <span>Page {jobsPage} / {jobsTotalPages}</span>
                  <button
                    type="button"
                    onClick={() => onJobsPageChange(Math.min(jobsTotalPages, jobsPage + 1))}
                    disabled={jobsPage === jobsTotalPages}
                  >
                    Next
                  </button>
                </footer>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

export default Settings;

