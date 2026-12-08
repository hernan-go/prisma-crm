export interface FacilitatorWorkspaceProfile {
  user: string;
  displayName: string;
  expiresAt: number;
  pdfMaterials?: boolean;
  canDelegate: boolean;
  activities: { id: number; name: string }[];
}

export interface FacilitatorAgenda {
  year: number;
  month: number;
  groups: {
    id: number;
    day: number;
    start: string;
    end: string;
    participants: { id: number; name: string; phone: string | null }[];
  }[];
}
