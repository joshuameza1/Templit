/** True when a Video Generator port accepts multiple wires of the same type. */
export function isVideoMediaMultiPort(
  portId: string,
  params: Record<string, unknown>,
): boolean {
  const imageInputs = Math.max(0, Number(params.imageInputs) || 0);
  const videoInputs = Math.max(0, Number(params.videoInputs) || 0);
  const audioInputs = Math.max(0, Number(params.audioInputs) || 0);

  if (imageInputs >= 3 && portId === 'image_3') return true;
  if (imageInputs === 1 && portId === 'image_1') return true;
  if (videoInputs === 1 && portId === 'video_1') return true;
  if (audioInputs === 1 && portId === 'audio_1') return true;
  return false;
}
