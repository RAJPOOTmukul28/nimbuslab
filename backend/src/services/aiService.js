const { OS_IMAGES, VM_LIMITS } = require('../config/systemConfig');

const VALID_IMAGE_IDS = new Set(OS_IMAGES.map((img) => img.id));

function clamp(num, min, max) {
  return Math.max(min, Math.min(max, Math.round(num)));
}

function slugifyName(text) {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join('-');
  return (clean || 'lab-vm').slice(0, 28);
}

/**
 * Transparent rule-based fallback used when no Hugging Face API key is set
 * or if the free inference endpoint is temporarily busy.
 */
function heuristicRecommend(prompt) {
  const p = prompt.toLowerCase();

  // Detect student/user count if mentioned (e.g., "40 students")
  const countMatch = p.match(/(\d+)\s*(students?|users?|devs?|people|seats?)/i);
  const userCount = countMatch ? Number(countMatch[1]) : 10;

  // Detect OS image preference
  let osImage = 'ubuntu-24.04';
  if (p.includes('windows') || p.includes('.net') || p.includes('sql server')) {
    osImage = 'windows-server-2022';
  } else if (p.includes('alpine') || p.includes('minimal') || p.includes('lightweight') || p.includes('tiny')) {
    osImage = 'alpine-3.20';
  } else if (p.includes('rocky') || p.includes('rhel') || p.includes('enterprise') || p.includes('devops')) {
    osImage = 'rocky-9';
  } else if (p.includes('fedora')) {
    osImage = 'fedora-40';
  } else if (p.includes('debian') || p.includes('postgres') || p.includes('database') || p.includes('db')) {
    osImage = 'debian-12';
  }

  // Size estimation based on workload keywords and headcount
  let vcpu = 2;
  let ramGb = 4;
  let reasoningParts = [];

  if (p.includes('ml') || p.includes('ai') || p.includes('deep learning') || p.includes('tensorflow') || p.includes('pytorch')) {
    vcpu = 8;
    ramGb = 16;
    reasoningParts.push('ML/AI workloads benefit from higher vCPU and RAM headroom');
  } else if (p.includes('database') || p.includes('postgres') || p.includes('mongodb') || p.includes('analytics') || p.includes('big data')) {
    vcpu = 4;
    ramGb = 12;
    reasoningParts.push('Database and analytics workloads are memory-intensive');
  } else if (p.includes('docker') || p.includes('kubernetes') || p.includes('k8s') || p.includes('jenkins')) {
    vcpu = 4;
    ramGb = 8;
    reasoningParts.push('Container/DevOps labs need moderate CPU and RAM');
  } else if (p.includes('python') || p.includes('java') || p.includes('web') || p.includes('node')) {
    vcpu = 2;
    ramGb = 4;
    reasoningParts.push('Standard programming lab baseline');
  }

  if (userCount >= 60) {
    vcpu = Math.max(vcpu, 8);
    ramGb = Math.max(ramGb, 16);
    reasoningParts.push(`scaled up for ~${userCount} concurrent users`);
  } else if (userCount >= 30) {
    vcpu = Math.max(vcpu, 4);
    ramGb = Math.max(ramGb, 8);
    reasoningParts.push(`scaled up for a class of ~${userCount} students`);
  } else if (userCount >= 15) {
    vcpu = Math.max(vcpu, 2);
    ramGb = Math.max(ramGb, 4);
  }

  // Enforce OS minimum requirements
  const imgObj = OS_IMAGES.find((i) => i.id === osImage);
  if (imgObj) {
    vcpu = Math.max(vcpu, imgObj.minVcpu);
    ramGb = Math.max(ramGb, imgObj.minRamGb);
  }

  const name = slugifyName(prompt);

  return {
    name,
    vcpu: clamp(vcpu, VM_LIMITS.minVcpu, VM_LIMITS.maxVcpu),
    ramGb: clamp(ramGb, VM_LIMITS.minRamGb, VM_LIMITS.maxRamGb),
    osImage,
    reasoning:
      reasoningParts.length > 0
        ? `Recommended ${vcpu} vCPU, ${ramGb} GB RAM on ${imgObj?.name || osImage}: ${reasoningParts.join('; ')}.`
        : `Balanced starter configuration on ${imgObj?.name || osImage}.`,
    provider: 'heuristic',
    model: 'built-in-rule-parser',
  };
}

/**
 * Calls free Hugging Face Inference Router API when HF_API_KEY is configured;
 * gracefully falls back to heuristicRecommend if unavailable.
 */
async function recommendVmConfig(prompt) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Please describe the VM you need in plain English.');
  }

  const hfApiKey = process.env.HF_API_KEY;
  const hfModel = process.env.HF_MODEL || 'Qwen/Qwen2.5-7B-Instruct';

  if (!hfApiKey) {
    return heuristicRecommend(cleanPrompt);
  }

  const systemInstruction = `You are a cloud VM sizing assistant for NimbusLab.
Available OS image IDs: ${OS_IMAGES.map((i) => i.id).join(', ')}.
Host maximums: ${VM_LIMITS.maxVcpu} vCPU, ${VM_LIMITS.maxRamGb} GB RAM.
Respond ONLY with a valid JSON object matching:
{"name":"short-kebab-name","vcpu":4,"ramGb":8,"osImage":"ubuntu-24.04","reasoning":"one short sentence"}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    const response = await fetch('https://router.huggingface.co/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: hfModel,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: cleanPrompt },
        ],
        temperature: 0.2,
        max_tokens: 180,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HF API returned status ${response.status}`);
    }

    const data = await response.json();
    const rawText = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON block in AI response');
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const osImage = VALID_IMAGE_IDS.has(parsed.osImage) ? parsed.osImage : 'ubuntu-24.04';
    const imgObj = OS_IMAGES.find((i) => i.id === osImage);

    return {
      name: slugifyName(String(parsed.name || cleanPrompt)),
      vcpu: clamp(Number(parsed.vcpu) || 2, imgObj?.minVcpu || 1, VM_LIMITS.maxVcpu),
      ramGb: clamp(Number(parsed.ramGb) || 4, imgObj?.minRamGb || 1, VM_LIMITS.maxRamGb),
      osImage,
      reasoning: String(parsed.reasoning || `Suggested by ${hfModel}`).slice(0, 240),
      provider: 'huggingface',
      model: hfModel,
    };
  } catch (err) {
    const fallback = heuristicRecommend(cleanPrompt);
    fallback.reasoning += ' (Fallback used because Hugging Face API was unreachable.)';
    return fallback;
  }
}

module.exports = { recommendVmConfig, heuristicRecommend };
