export interface LabelRecord {
  patientId: string;
  sliceIndex: number;
  label: 0 | 1; // 0: Normal, 1: Non-contact
}

export interface FileData {
  id: string;
  name: string;
  file: File;
  volume: any | null; // NiftiVolume | null
  totalSlices: number;
  labels: Record<number, 0 | 1>;
  isLoading?: boolean;
}
