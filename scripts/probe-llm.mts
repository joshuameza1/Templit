import { fetchObjectInfo } from '../packages/comfyui/src/discover.ts';
import { probeLlmModelReady } from '../packages/comfyui/src/localReadiness.ts';
import { formatComfyLlmRef } from '../packages/comfyui/src/discoverLlm.ts';

const base = process.argv[2] ?? 'http://10.1.153.119:8188';
const modelName = process.argv[3] ?? 'Qwen3VL-4B-Instruct-Q4_K_M.gguf';

const info = await fetchObjectInfo(base);
const model = {
  id: formatComfyLlmRef('AILab_QwenVL_GGUF', modelName),
  label: modelName,
  backend: 'AILab_QwenVL_GGUF' as const,
  modelName,
  supportsVision: true,
  usesLocalWeights: true,
  description: '',
};

console.log('Probing', modelName, 'on', base);
const r = await probeLlmModelReady(base, model, info, (m) => console.log(' ', m));
console.log('RESULT:', JSON.stringify(r, null, 2));

// Also print full validation error if prompt rejected without running
if (!r.ready && r.reason?.includes('node_errors')) {
  console.log('\nFull error:', r.reason);
}
