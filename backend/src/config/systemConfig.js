/**
 * SINGLE SOURCE OF TRUTH — NimbusLab System Parameters
 * Cloud Hackathon 2026 · Problem 1: NimbusLab (Mini IaaS Console)
 *
 * All problem-statement values live here so they are easy to find,
 * explain during the viva, and change live if asked.
 */

const PHYSICAL_HOSTS = 4;
const CORES_PER_HOST = 16;
const RAM_GB_PER_HOST = 32;
const CPU_OVERCOMMIT_RATIO = 1.5; // RAM is NEVER overcommitted
const VCPU_PER_HOST = Math.floor(CORES_PER_HOST * CPU_OVERCOMMIT_RATIO); // 24 vCPU

const DEFAULT_PLACEMENT_POLICY = 'best-fit';
const ALLOWED_PLACEMENT_POLICIES = ['best-fit', 'first-fit'];

const BILLING_RATES = {
  vcpuPerHourInr: 3.0,   // ₹3 per vCPU-hour
  ramGbPerHourInr: 0.5,  // ₹0.50 per GB-hour of RAM
};

const PROBLEM_METADATA = {
  problemNumber: 1,
  problemName: 'NimbusLab',
  course: 'Fundamental Cloud Computing (25VA302)',
  defaultRollNo: '2500321530119',
};

// Power model for the bonus Consolidation energy-savings estimate
const POWER_MODEL = {
  idleWattsPerHost: 120,      // Typical idle rack server draw
  peakWattsPerHost: 350,      // Max load draw
  electricityInrPerKwh: 8.0,  // Approximate campus electricity tariff
  co2KgPerKwh: 0.82,          // India grid average emission factor
  hoursPerMonth: 730,
};

// OS Image Catalogue (minimum 4 required; 6 provided for ABES labs)
const OS_IMAGES = [
  {
    id: 'ubuntu-24.04',
    name: 'Ubuntu 24.04 LTS',
    family: 'Linux',
    minVcpu: 1,
    minRamGb: 1,
    description: 'General-purpose lab VM for Python, C/C++, web dev, and Docker.',
  },
  {
    id: 'debian-12',
    name: 'Debian 12 Bookworm',
    family: 'Linux',
    minVcpu: 1,
    minRamGb: 1,
    description: 'Stable lightweight server OS ideal for backend services and DB labs.',
  },
  {
    id: 'fedora-40',
    name: 'Fedora 40 Server',
    family: 'Linux',
    minVcpu: 2,
    minRamGb: 2,
    description: 'Modern toolchain OS for cloud-native and systems programming.',
  },
  {
    id: 'alpine-3.20',
    name: 'Alpine Linux 3.20',
    family: 'Linux',
    minVcpu: 1,
    minRamGb: 1,
    description: 'Ultra-minimal container-friendly Linux image for networking labs.',
  },
  {
    id: 'rocky-9',
    name: 'Rocky Linux 9',
    family: 'Linux',
    minVcpu: 2,
    minRamGb: 2,
    description: 'RHEL-compatible enterprise Linux for DevOps and sysadmin courses.',
  },
  {
    id: 'windows-server-2022',
    name: 'Windows Server 2022',
    family: 'Windows',
    minVcpu: 2,
    minRamGb: 4,
    description: 'Evaluation image for .NET, SQL Server, and Active Directory labs.',
  },
];

// Initial simulated physical host pool
const INITIAL_HOSTS = Array.from({ length: PHYSICAL_HOSTS }, (_, idx) => ({
  id: `host-${idx + 1}`,
  name: `Host-${idx + 1}`,
  zone: idx < 2 ? 'rack-a' : 'rack-b',
  physicalCores: CORES_PER_HOST,
  physicalRamGb: RAM_GB_PER_HOST,
  virtualVcpu: VCPU_PER_HOST,
  virtualRamGb: RAM_GB_PER_HOST, // RAM is NEVER overcommitted
}));

// Safe limits for creating a single VM request
const VM_LIMITS = {
  minVcpu: 1,
  maxVcpu: VCPU_PER_HOST,
  minRamGb: 1,
  maxRamGb: RAM_GB_PER_HOST,
};

module.exports = {
  PHYSICAL_HOSTS,
  CORES_PER_HOST,
  RAM_GB_PER_HOST,
  CPU_OVERCOMMIT_RATIO,
  VCPU_PER_HOST,
  DEFAULT_PLACEMENT_POLICY,
  ALLOWED_PLACEMENT_POLICIES,
  BILLING_RATES,
  PROBLEM_METADATA,
  POWER_MODEL,
  OS_IMAGES,
  INITIAL_HOSTS,
  VM_LIMITS,
};
