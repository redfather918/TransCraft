const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initialize projects file
if (!fs.existsSync(PROJECTS_FILE)) {
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify([]));
}

function loadProjects() {
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveProjects(projects) {
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2));
}

function createProject(data) {
  const projects = loadProjects();
  const project = {
    id: 'proj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'created',
    currentStep: 0,
    ...data
  };
  projects.push(project);
  saveProjects(projects);
  return project;
}

function getProject(id) {
  const projects = loadProjects();
  return projects.find(p => p.id === id);
}

function updateProject(id, updates) {
  const projects = loadProjects();
  const idx = projects.findIndex(p => p.id === id);
  if (idx === -1) return null;
  projects[idx] = {
    ...projects[idx],
    ...updates,
    updatedAt: new Date().toISOString()
  };
  saveProjects(projects);
  return projects[idx];
}

function deleteProject(id) {
  const projects = loadProjects();
  const filtered = projects.filter(p => p.id !== id);
  saveProjects(filtered);
  return filtered.length < projects.length;
}

function listProjects() {
  return loadProjects().sort((a, b) =>
    new Date(b.updatedAt) - new Date(a.updatedAt)
  );
}

module.exports = {
  loadProjects,
  saveProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
  listProjects
};
