// src/pages/AboutPage.js
import React from 'react';
import Header from '../components/layout/Header';
import './AboutPage.css';

// Import Collaboration Logos from the assets folder
import tupLogo from '../assets/tup_logo.png';
import dlsuLogo from '../assets/dlsu_logo.png';
import bulsuLogo from '../assets/bulsu_logo.png';
import chedLogo from '../assets/ched_logo.png';
import dpwhLogo from '../assets/dpwh_logo.png';

const AboutPage = () => {
  const collaborators = [
    { name: 'Technological University of the Philippines', logoImg: tupLogo, fallback: 'TUP' },
    { name: 'De La Salle University', logoImg: dlsuLogo, fallback: 'DLSU' },
    { name: 'Bulacan State University', logoImg: bulsuLogo, fallback: 'BulSU' },
    { name: 'Commission on Higher Education', logoImg: chedLogo, fallback: 'CHED' },
    { name: 'Department of Public Works and Highways', logoImg: dpwhLogo, fallback: 'DPWH' }
  ];

  const projectTeam = [
    { name: 'Dr. Ryan Reyes', role: 'Project Leader' },
    { name: 'Dr. Ira Estropia', role: 'Project Member' },
    { name: 'Engr. Immanuel Jose C. Valencia', role: 'Project Member' },
    { name: 'Dr. Lean Karlo Tolentino', role: 'Project Member' },
    { name: 'Engr. Mark Melgrito', role: 'Project Member' },
    { name: 'Engr. Jessica Velasco', role: 'Project Member' },
    { name: 'Engr. Christopher Cunanan', role: 'PhD Graduate Student Collaborator' }
  ];

  const technicalTeam = [
    { name: 'Engr. Joseph Den Amores', role: 'Technical Assistant II' },
    { name: 'Engr. Charles Darwin Maddela', role: 'Technical Assistant II' },
    { name: 'Engr. Victor Sebastian Bondoc', role: 'Technical Assistant I' },
    { name: 'Engr. Julius Nikolai Bernardo', role: 'Technical Assistant I' },
    { name: 'Ms. Maria Kristinna Alina', role: 'Technical Assistant I' }
  ];

  return (
    <div className="page-layout layout-about-container-view">
      <Header />
      
      <div className="page-content">
        <div className="page-container inner-about-wrapper">
          
          {/* Main Branding Banner */}
          <div className="about-banner">
            <h1 className="about-banner-title">RCMED</h1>
            <p className="about-banner-description">
              Road Condition Monitoring and Evaluation Device for Philippine Road Pavements
            </p>
            <p className="brand-collab-subtitle">
              A Collaboration between TUP, DLSU, BulSU, CHED, and DPWH
            </p>
          </div>

          {/* Section: About the Project */}
          <section className="about-section-overview">
            <h2 className="overview-heading-node">About the Project</h2>
            <p className="overview-justified-paragraph">
              RCMED is a technology-driven system designed to automate and enhance road pavement damage detection, classification, and evaluation across the Philippines. By integrating deep learning models with geotagged mobile data collection, the platform provides a more objective and efficient approach to road condition assessment. This project supports faster decision-making for government agencies, ensuring that road maintenance and infrastructure improvements are guided by accurate, real-time data.
            </p>
          </section>

          {/* Section: Project Collaboration */}
          <section className="about-grid-block-section">
            <h2 className="section-grid-title">Project Collaboration</h2>
            <div className="collaborators-grid">
              {collaborators.map((org, index) => (
                <div key={index} className="collab-card">
                  <div className="collab-logo-container">
                    {org.logoImg ? (
                      <img 
                        src={org.logoImg} 
                        alt={`${org.fallback} logo`} 
                        className="collab-img"
                        onError={(e) => {
                          // Secure layout patch: query selector safely bypasses hidden virtual DOM comments
                          e.target.style.display = 'none';
                          const container = e.target.closest('.collab-logo-container');
                          if (container) {
                            const fallbackBox = container.querySelector('.collab-logo-placeholder');
                            if (fallbackBox) fallbackBox.style.display = 'flex';
                          }
                        }}
                      />
                    ) : null}
                    <div 
                      className="collab-logo-placeholder" 
                      style={{ display: org.logoImg ? 'none' : 'flex' }}
                    >
                      {org.fallback}
                    </div>
                  </div>
                  <h4 className="collab-card-title">{org.name}</h4>
                </div>
              ))}
            </div>
          </section>

          {/* Section: Project Team */}
          <section className="about-grid-block-section">
            <h2 className="section-grid-title">Project Team</h2>
            <div className="roster-grid">
              {projectTeam.map((member, index) => (
                <div key={index} className="profile-card">
                  <div className="profile-avatar avatar-project-team">👤</div>
                  <div className="profile-info">
                    <h4>{member.name}</h4>
                    <p>{member.role}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section: Technical Team */}
          <section className="about-grid-block-section">
            <h2 className="section-grid-title">Technical Team</h2>
            <div className="roster-grid">
              {technicalTeam.map((member, index) => (
                <div key={index} className="profile-card">
                  <div className="profile-avatar avatar-technical-team">👤</div>
                  <div className="profile-info">
                    <h4>{member.name}</h4>
                    <p>{member.role}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
};

export default AboutPage;