export interface HiggsfieldImageMediaInput {
  role: 'image';
  data: {
    id: string;
    type: 'media_input';
    url: string;
  };
}

export interface HiggsfieldReferenceElement {
  id: string;
  name: string;
  category: string;
  medias: unknown[];
  description: null;
  ip_detected: boolean;
  video_medias: unknown[];
}

export interface HiggsfieldJob {
  id: string;
  status: string;
  display_name?: string;
  job_set_type?: string;
  result_url?: string;
  created_at?: number;
  params?: {
    width?: number;
    height?: number;
    aspect_ratio?: string;
    resolution?: string;
    prompt?: string;
  };
}

export interface HiggsfieldModelListEntry {
  display_name: string;
  job_set_type: string;
  type: string;
}
