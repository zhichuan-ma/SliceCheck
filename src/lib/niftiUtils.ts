import * as nifti from 'nifti-reader-js';
import pako from 'pako';

export interface NiftiVolume {
  header: any;
  image: ArrayBuffer;
  dims: number[];
  pixdims: number[];
  isLittleEndian: boolean;
}

export function parseNifti(data: ArrayBuffer): NiftiVolume | null {
  let buffer = data;

  if (nifti.isCompressed(buffer)) {
    buffer = pako.inflate(buffer).buffer;
  }

  if (nifti.isNIFTI(buffer)) {
    const header = nifti.readHeader(buffer);
    const image = nifti.readImage(header, buffer);
    const dims = header.dims; // [dim, x, y, z, t, ...]
    const pixdims = header.pixDims; // [?, dx, dy, dz, ...]

    return {
      header,
      image,
      dims,
      pixdims,
      isLittleEndian: header.littleEndian,
    };
  }

  return null;
}

export function getSlice(
  volume: NiftiVolume, 
  cursor: { x: number, y: number, z: number }, 
  orientation: 'axial' | 'coronal' | 'sagittal' = 'axial'
): Float32Array {
  const { header, image, dims } = volume;
  const width = dims[1];
  const height = dims[2];
  const depth = dims[3];
  
  let typedData: any;
  
  if (header.datatypeCode === nifti.NIFTI1.TYPE_UINT8) {
    typedData = new Uint8Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_INT16) {
    typedData = new Int16Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_INT32) {
    typedData = new Int32Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_FLOAT32) {
    typedData = new Float32Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_FLOAT64) {
    typedData = new Float64Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_INT8) {
    typedData = new Int8Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_UINT16) {
    typedData = new Uint16Array(image);
  } else if (header.datatypeCode === nifti.NIFTI1.TYPE_UINT32) {
    typedData = new Uint32Array(image);
  } else {
    typedData = new Float32Array(image);
  }

  let sliceWidth = 0;
  let sliceHeight = 0;
  let sliceData: Float32Array;

  // Clamp cursor
  const cx = Math.max(0, Math.min(width - 1, Math.floor(cursor.x)));
  const cy = Math.max(0, Math.min(height - 1, Math.floor(cursor.y)));
  const cz = Math.max(0, Math.min(depth - 1, Math.floor(cursor.z)));

  switch (orientation) {
    case 'axial': // Slices along Z (depth), shows X-Y plane
      sliceWidth = width;
      sliceHeight = height;
      sliceData = new Float32Array(sliceWidth * sliceHeight);
      const zOffset = cz * width * height;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          sliceData[y * width + x] = typedData[zOffset + y * width + x];
        }
      }
      break;

    case 'coronal': // Slices along Y, shows X-Z plane
      sliceWidth = width;
      sliceHeight = depth;
      sliceData = new Float32Array(sliceWidth * sliceHeight);
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          sliceData[(depth - 1 - z) * width + x] = typedData[z * width * height + cy * width + x];
        }
      }
      break;

    case 'sagittal': // Slices along X, shows Y-Z plane
      sliceWidth = height;
      sliceHeight = depth;
      sliceData = new Float32Array(sliceWidth * sliceHeight);
      for (let z = 0; z < depth; z++) {
        for (let y = 0; y < height; y++) {
          sliceData[(depth - 1 - z) * height + y] = typedData[z * width * height + y * width + cx];
        }
      }
      break;
    default:
      sliceData = new Float32Array(0);
  }

  return sliceData;
}

export function applyHistogramEqualization(data: Float32Array): Float32Array {
  const len = data.length;
  if (len === 0) return data;

  // Find min and max
  let min = data[0];
  let max = data[0];
  for (let i = 1; i < len; i++) {
    if (data[i] < min) min = data[i];
    if (data[i] > max) max = data[i];
  }

  if (max === min) return new Float32Array(len).fill(0);

  // Normalize to 0-255 for histogram
  const normalized = new Uint8ClampedArray(len);
  const range = max - min;
  for (let i = 0; i < len; i++) {
    normalized[i] = Math.round(((data[i] - min) / range) * 255);
  }

  // Calculate histogram
  const hist = new Array(256).fill(0);
  for (let i = 0; i < len; i++) {
    hist[normalized[i]]++;
  }

  // Calculate CDF
  const cdf = new Array(256).fill(0);
  cdf[0] = hist[0];
  for (let i = 1; i < 256; i++) {
    cdf[i] = cdf[i - 1] + hist[i];
  }

  // Equalize
  const cdfMin = cdf.find(val => val > 0) || 0;
  const result = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const val = normalized[i];
    result[i] = ((cdf[val] - cdfMin) / (len - cdfMin)) * 255;
  }

  return result;
}
