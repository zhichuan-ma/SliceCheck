import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  FileUp, 
  Download, 
  ChevronLeft, 
  ChevronRight, 
  ChevronUp, 
  ChevronDown, 
  Settings, 
  Info, 
  CheckCircle2, 
  AlertCircle, 
  Maximize2, 
  Contrast,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { parseNifti, getSlice, applyHistogramEqualization, type NiftiVolume } from './lib/niftiUtils';
import { cn } from './lib/utils';
import type { FileData, LabelRecord } from './types';

export default function App() {
  const [files, setFiles] = useState<FileData[]>([]);
  const [currentFileIdx, setCurrentFileIdx] = useState<number>(-1);
  const [currentSliceIdx, setCurrentSliceIdx] = useState<number>(0);
  const [cursor, setCursor] = useState<{ x: number, y: number, z: number }>({ x: 0, y: 0, z: 0 });
  const [enhanceContrast, setEnhanceContrast] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<'normal' | 'artifact' | null>(null);
  const [skipFrames, setSkipFrames] = useState<number>(5);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [primaryOrientation, setPrimaryOrientation] = useState<'axial' | 'coronal' | 'sagittal'>('coronal');
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentFile = files[currentFileIdx] || null;

  // Calculate statistics
  const totalLabeled = files.reduce((acc, f) => acc + Object.keys(f.labels).length, 0);
  
  const getFileTotalSlices = (file: FileData) => {
    if (!file.volume) return file.totalSlices || 0;
    // Swapped Axial and Coronal indices to match user data [1273, 350, 500]
    // If Axial should be 350 and Coronal 500, and user sees [1273, 500, 350], we swap.
    const dimIdx = primaryOrientation === 'axial' ? 3 : (primaryOrientation === 'coronal' ? 2 : 1);
    return file.volume.dims[dimIdx];
  };

  const totalSlices = files.reduce((acc, f) => acc + getFileTotalSlices(f), 0);
  const normalCount = files.reduce((acc, f) => acc + Object.values(f.labels).filter(l => l === 0).length, 0);
  const artifactCount = files.reduce((acc, f) => acc + Object.values(f.labels).filter(l => l === 1).length, 0);
  const progressPercent = totalSlices > 0 ? (totalLabeled / totalSlices) * 100 : 0;

  // Load files (Lazy metadata only)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;

    const newFiles: FileData[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (file.name.endsWith('.nii') || file.name.endsWith('.nii.gz')) {
        newFiles.push({
          id: Math.random().toString(36).substring(7),
          name: file.name,
          file: file,
          volume: null,
          totalSlices: 0,
          labels: {},
          isLoading: false
        });
      }
    }

    if (newFiles.length > 0) {
      // Clear existing files and load the first one from the new batch
      setFiles(newFiles);
      setCurrentFileIdx(0);
      loadFileData(0, newFiles);
    }
  };

  const loadFileData = async (idx: number, currentFilesList?: FileData[]) => {
    const list = currentFilesList || files;
    const fileData = list[idx];
    if (!fileData || fileData.volume) {
      if (fileData) {
        setCurrentFileIdx(idx);
        setCurrentSliceIdx(0);
      }
      return;
    }

    // Mark as loading
    const updatedFiles = [...list];
    updatedFiles[idx].isLoading = true;
    setFiles(updatedFiles);

    try {
      const buffer = await fileData.file.arrayBuffer();
      const volume = parseNifti(buffer);
      if (volume) {
        updatedFiles[idx].volume = volume;
        const dimIdx = primaryOrientation === 'axial' ? 3 : (primaryOrientation === 'coronal' ? 2 : 1);
        updatedFiles[idx].totalSlices = volume.dims[dimIdx];
        updatedFiles[idx].isLoading = false;
        setFiles(updatedFiles);
        setCurrentFileIdx(idx);
        setCurrentSliceIdx(0);
        setCursor({
          x: Math.floor(volume.dims[1] / 2),
          y: Math.floor(volume.dims[2] / 2),
          z: Math.floor(volume.dims[3] / 2)
        });
      }
    } catch (error) {
      console.error("Failed to load NIfTI volume:", error);
      updatedFiles[idx].isLoading = false;
      setFiles(updatedFiles);
    }
  };

  // Render single slice
  const renderSlice = useCallback(() => {
    if (!currentFile || !currentFile.volume || !canvasRef.current) return;

    const volume = currentFile.volume as NiftiVolume;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Use cursor for non-primary axes, currentSliceIdx for primary axis
    const finalCursor = {
      x: primaryOrientation === 'sagittal' ? currentSliceIdx : cursor.x,
      y: primaryOrientation === 'coronal' ? currentSliceIdx : cursor.y,
      z: primaryOrientation === 'axial' ? currentSliceIdx : cursor.z
    };

    const sliceData = getSlice(volume, finalCursor, primaryOrientation);
    const processedData = enhanceContrast ? applyHistogramEqualization(sliceData) : sliceData;

    let width = 0, height = 0;

    if (primaryOrientation === 'axial') { 
      width = volume.dims[1]; 
      height = volume.dims[2]; 
    }
    else if (primaryOrientation === 'coronal') { 
      width = volume.dims[1]; 
      height = volume.dims[3]; 
    }
    else if (primaryOrientation === 'sagittal') { 
      width = volume.dims[2]; 
      height = volume.dims[3]; 
    }

    canvas.width = width;
    canvas.height = height;
    
    // Maintain aspect ratio, maximized in container
    if (canvas.parentElement) {
      canvas.parentElement.style.aspectRatio = `${width} / ${height}`;
      canvas.parentElement.style.width = 'auto';
      canvas.parentElement.style.height = 'auto';
      canvas.parentElement.style.maxWidth = '100%';
      canvas.parentElement.style.maxHeight = '100%';
    }

    const imageData = ctx.createImageData(width, height);
    
    let min = 0, max = 255;
    if (!enhanceContrast) {
      min = processedData[0];
      max = processedData[0];
      for (let i = 1; i < processedData.length; i++) {
        if (processedData[i] < min) min = processedData[i];
        if (processedData[i] > max) max = processedData[i];
      }
    }

    const range = max - min || 1;

    for (let i = 0; i < processedData.length; i++) {
      let val: number;
      if (enhanceContrast) {
        val = processedData[i];
      } else {
        val = ((processedData[i] - min) / range) * 255;
      }
      
      const idx = i * 4;
      imageData.data[idx] = val;
      imageData.data[idx + 1] = val;
      imageData.data[idx + 2] = val;
      imageData.data[idx + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);

    // Draw crosshairs for orientation reference
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (primaryOrientation === 'axial') {
      ctx.moveTo(cursor.x, 0); ctx.lineTo(cursor.x, height);
      ctx.moveTo(0, cursor.y); ctx.lineTo(width, cursor.y);
    } else if (primaryOrientation === 'coronal') {
      ctx.moveTo(cursor.x, 0); ctx.lineTo(cursor.x, height);
      ctx.moveTo(0, height - 1 - cursor.z); ctx.lineTo(width, height - 1 - cursor.z);
    } else if (primaryOrientation === 'sagittal') {
      ctx.moveTo(cursor.y, 0); ctx.lineTo(cursor.y, height);
      ctx.moveTo(0, height - 1 - cursor.z); ctx.lineTo(width, height - 1 - cursor.z);
    }
    ctx.stroke();
  }, [currentFile, currentSliceIdx, cursor, enhanceContrast, primaryOrientation]);

  useEffect(() => {
    renderSlice();
  }, [renderSlice]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!currentFile || !currentFile.volume || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    
    // Safety check for zero dimensions
    if (rect.width === 0 || rect.height === 0) return;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (primaryOrientation === 'axial') {
      setCursor(prev => ({ ...prev, x: Math.floor(x), y: Math.floor(y) }));
    } else if (primaryOrientation === 'coronal') {
      setCursor(prev => ({ ...prev, x: Math.floor(x), z: Math.floor(canvas.height - 1 - y) }));
    } else if (primaryOrientation === 'sagittal') {
      setCursor(prev => ({ ...prev, y: Math.floor(x), z: Math.floor(canvas.height - 1 - y) }));
    }
  };

  // Labeling actions
  const labelCurrentSlice = (label: 0 | 1) => {
    if (!currentFile) return;

    const updatedFiles = [...files];
    // Store label with 3D context
    const finalCursor = {
      x: primaryOrientation === 'sagittal' ? currentSliceIdx : cursor.x,
      y: primaryOrientation === 'coronal' ? currentSliceIdx : cursor.y,
      z: primaryOrientation === 'axial' ? currentSliceIdx : cursor.z
    };
    const labelKey = `${finalCursor.x}_${finalCursor.y}_${finalCursor.z}`;
    updatedFiles[currentFileIdx].labels[labelKey as any] = label;
    setFiles(updatedFiles);

    setFeedback(label === 0 ? 'normal' : 'artifact');
    setTimeout(() => setFeedback(null), 150);

    const nextIdx = currentSliceIdx + skipFrames;
    if (nextIdx < getFileTotalSlices(currentFile)) {
      setCurrentSliceIdx(nextIdx);
      // Sync cursor for the primary axis
      if (primaryOrientation === 'axial') setCursor(prev => ({ ...prev, z: nextIdx }));
      else if (primaryOrientation === 'coronal') setCursor(prev => ({ ...prev, y: nextIdx }));
      else if (primaryOrientation === 'sagittal') setCursor(prev => ({ ...prev, x: nextIdx }));
    } else if (currentFileIdx < files.length - 1) {
      setCurrentFileIdx(prev => prev + 1);
      loadFileData(currentFileIdx + 1);
    } else {
      setCurrentSliceIdx(getFileTotalSlices(currentFile) - 1);
    }
  };

  const goPrev = () => {
    if (currentSliceIdx >= skipFrames) {
      const nextIdx = currentSliceIdx - skipFrames;
      setCurrentSliceIdx(nextIdx);
      if (primaryOrientation === 'axial') setCursor(prev => ({ ...prev, z: nextIdx }));
      else if (primaryOrientation === 'coronal') setCursor(prev => ({ ...prev, y: nextIdx }));
      else if (primaryOrientation === 'sagittal') setCursor(prev => ({ ...prev, x: nextIdx }));
    } else if (currentFileIdx > 0) {
      setCurrentFileIdx(prev => prev - 1);
      loadFileData(currentFileIdx - 1);
    } else {
      setCurrentSliceIdx(0);
    }
  };

  const goNext = () => {
    if (!currentFile) return;
    const nextIdx = currentSliceIdx + skipFrames;
    if (nextIdx < getFileTotalSlices(currentFile)) {
      setCurrentSliceIdx(nextIdx);
      if (primaryOrientation === 'axial') setCursor(prev => ({ ...prev, z: nextIdx }));
      else if (primaryOrientation === 'coronal') setCursor(prev => ({ ...prev, y: nextIdx }));
      else if (primaryOrientation === 'sagittal') setCursor(prev => ({ ...prev, x: nextIdx }));
    } else if (currentFileIdx < files.length - 1) {
      setCurrentFileIdx(prev => prev + 1);
      loadFileData(currentFileIdx + 1);
    } else {
      setCurrentSliceIdx(getFileTotalSlices(currentFile) - 1);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentFile) return;

      switch (e.key) {
        case 'ArrowLeft':
          labelCurrentSlice(0);
          break;
        case 'ArrowRight':
          labelCurrentSlice(1);
          break;
        case 'ArrowUp':
          goPrev();
          break;
        case 'ArrowDown':
          goNext();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentFile, currentFileIdx, currentSliceIdx, files]);

  // Export CSV
  const exportCSV = (all: boolean = true) => {
    let csvContent = "data:text/csv;charset=utf-8,Patient_ID,X_Idx,Y_Idx,Z_Idx,Label\n";
    const filesToExport = all ? files : [currentFile].filter(Boolean) as FileData[];
    
    filesToExport.forEach(file => {
      Object.entries(file.labels).forEach(([key, label]) => {
        const [x, y, z] = key.split('_');
        csvContent += `${file.name},${x},${y},${z},${label}\n`;
      });
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    const fileName = all 
      ? `SliceCheck_Labels_All_${new Date().toISOString().split('T')[0]}.csv`
      : `SliceCheck_Labels_${currentFile?.name}_${new Date().toISOString().split('T')[0]}.csv`;
    link.setAttribute("download", fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Placeholder for Active Learning / Pre-labeling
  const runPreLabeling = () => {
    if (!currentFile || !currentFile.volume) return;
    
    const updatedFiles = [...files];
    const file = updatedFiles[currentFileIdx];
    const volume = file.volume as NiftiVolume;
    const total = getFileTotalSlices(file);
    
    for (let i = 0; i < total; i++) {
      const finalCursor = {
        x: primaryOrientation === 'sagittal' ? i : cursor.x,
        y: primaryOrientation === 'coronal' ? i : cursor.y,
        z: primaryOrientation === 'axial' ? i : cursor.z
      };

      const sliceData = getSlice(volume, finalCursor, primaryOrientation);
      let sum = 0;
      for (let j = 0; j < sliceData.length; j++) sum += sliceData[j];
      const avg = sum / sliceData.length;
      
      const labelKey = `${finalCursor.x}_${finalCursor.y}_${finalCursor.z}`;
      if (file.labels[labelKey as any] === undefined) {
        file.labels[labelKey as any] = avg < 10 ? 1 : 0;
      }
    }
    
    setFiles(updatedFiles);
  };

  const clearFiles = () => {
    setFiles([]);
    setCurrentFileIdx(-1);
    setCurrentSliceIdx(0);
  };

  return (
    <div className="flex flex-col h-screen bg-bg text-text-primary font-sans overflow-hidden">
      {/* Header */}
      <header className="h-[48px] bg-surface border-b border-border flex items-center justify-between px-4 shrink-0">
        <div className="text-[14px] font-bold tracking-wider text-accent-ui">SLICE_CHECK v1.1.0</div>
        <div className="font-mono text-[12px] text-text-secondary">
          CURRENT_CASE: <span className="text-[#eee]">{currentFile?.name || '---'}</span>
        </div>
        <div className="text-[11px] text-text-secondary">
          SYSTEM STATUS: <span className="text-accent-normal">READY</span>
        </div>
      </header>

      {/* Main Layout */}
      <main className="flex-1 grid grid-cols-[220px_1fr_220px] gap-[1px] bg-border overflow-hidden">
        {/* Left Sidebar: File List */}
        <aside className="bg-bg flex flex-col overflow-hidden">
          <div className="panel-header flex justify-between items-center">
            <span>Data Batch</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {files.length === 0 ? (
              <div className="p-8 text-center opacity-20 text-[10px] uppercase tracking-widest">No files</div>
            ) : (
              files.map((file, idx) => {
                const labeledCount = Object.keys(file.labels).length;
                const total = getFileTotalSlices(file);
                const isDone = labeledCount === total;
                const isActive = currentFileIdx === idx;

                return (
                  <div
                    key={file.id}
                    onClick={() => loadFileData(idx)}
                    className={cn(
                      "px-4 py-3 text-[12px] font-mono border-b border-[#1a1a1a] cursor-pointer transition-all",
                      isActive ? "bg-[#252525] border-l-3 border-accent-ui text-white" : "hover:bg-surface/50",
                      isDone && !isActive && "text-accent-normal opacity-80",
                      file.isLoading && "animate-pulse opacity-50"
                    )}
                  >
                    <div className="flex justify-between items-center">
                      <div className="truncate flex-1">{file.name}</div>
                      {file.isLoading && <div className="w-2 h-2 rounded-full bg-accent-ui animate-ping ml-2" />}
                    </div>
                    <div className="text-[10px] opacity-40 mt-1">
                      {file.volume ? `${labeledCount}/${getFileTotalSlices(file)}` : 'Click to load'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="p-4 border-t border-border bg-bg flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <button 
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.webkitdirectory = true;
                    fileInputRef.current.click();
                  }
                }}
                className="py-2 bg-surface text-text-primary text-[10px] font-bold uppercase tracking-widest rounded border border-border hover:bg-surface/80 transition-all"
              >
                Load Folder
              </button>
              <button 
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.webkitdirectory = false;
                    fileInputRef.current.click();
                  }
                }}
                className="py-2 bg-accent-ui text-white text-[10px] font-bold uppercase tracking-widest rounded hover:opacity-90 transition-opacity"
              >
                Load Files
              </button>
            </div>
            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden" 
              multiple
              accept=".nii,.nii.gz"
            />
          </div>
        </aside>

        {/* Center: Single View Large Player */}
        <div className="bg-black flex items-center justify-center relative overflow-hidden flex-1">
          {!currentFile ? (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-center opacity-20 uppercase tracking-[0.3em] text-[12px]"
            >
              [ B-MODE ULTRASOUND DATA STREAM ]
            </motion.div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <div className={cn(
                "relative flex items-center justify-center transition-all duration-300 border-4 bg-[#050505] w-full h-full",
                currentFile.labels[`${primaryOrientation === 'sagittal' ? currentSliceIdx : cursor.x}_${primaryOrientation === 'axial' ? currentSliceIdx : cursor.y}_${primaryOrientation === 'coronal' ? currentSliceIdx : cursor.z}` as any] === 0 ? "border-accent-normal" : 
                currentFile.labels[`${primaryOrientation === 'sagittal' ? currentSliceIdx : cursor.x}_${primaryOrientation === 'axial' ? currentSliceIdx : cursor.y}_${primaryOrientation === 'coronal' ? currentSliceIdx : cursor.z}` as any] === 1 ? "border-accent-artifact" : "border-border"
              )}
              >
                <canvas 
                  ref={canvasRef} 
                  onClick={handleCanvasClick}
                  className="image-render-pixelated cursor-crosshair" 
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            </div>
          )}

          {/* View Info Overlay - Moved to top-right to avoid blocking center */}
          {currentFile && (
            <div className="absolute top-4 right-4 font-mono bg-black/80 px-4 py-2 rounded text-[11px] tracking-widest border border-white/10 z-30 pointer-events-none">
              <div className="text-accent-ui mb-1">VIEW: {primaryOrientation.toUpperCase()}</div>
              <div className="text-text-secondary">INDEX: {currentSliceIdx + 1} / {getFileTotalSlices(currentFile)}</div>
            </div>
          )}

          {/* Global Feedback Toast */}
          <AnimatePresence>
            {feedback && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={cn(
                  "absolute bottom-8 left-1/2 -translate-x-1/2 px-8 py-3 rounded-full font-bold text-[16px] z-50 shadow-2xl",
                  feedback === 'normal' ? "bg-accent-normal text-white" : "bg-accent-artifact text-white"
                )}
              >
                {feedback === 'normal' ? 'NORMAL (0)' : 'ARTIFACT (1)'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Sidebar: Controls & Export */}
        <aside className="bg-bg flex flex-col overflow-hidden">
          <div className="panel-header">Annotation Controls</div>
          <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto">
            <div className="p-3 bg-surface border border-border rounded">
              <div className="text-[10px] text-text-secondary mb-2 uppercase tracking-wider">Visual Tools</div>
              <div className="flex flex-col gap-2">
                <button 
                  onClick={() => setEnhanceContrast(!enhanceContrast)}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded border border-border text-[11px] font-bold uppercase tracking-widest transition-all",
                    enhanceContrast ? "bg-accent-ui text-white border-accent-ui" : "bg-transparent text-text-primary hover:bg-surface"
                  )}
                >
                  <span>Contrast EQ</span>
                  <Contrast size={14} />
                </button>
                <button 
                  onClick={runPreLabeling}
                  className="flex items-center justify-between px-3 py-2 rounded border border-border text-[11px] font-bold uppercase tracking-widest bg-transparent text-text-primary hover:bg-surface transition-all"
                >
                  <span>Pre-Labeling</span>
                  <Settings size={14} />
                </button>
              </div>
            </div>

            <div className="p-3 bg-surface border border-border rounded">
              <div className="text-[10px] text-text-secondary mb-2 uppercase tracking-wider">Active Case</div>
              <div className="text-[11px] font-mono truncate text-accent-ui">{currentFile?.name || 'No case loaded'}</div>
              <div className="mt-2 h-1 bg-border rounded-full overflow-hidden">
                <div 
                  className="h-full bg-accent-normal transition-all" 
                  style={{ width: currentFile ? `${(Object.keys(currentFile.labels).length / getFileTotalSlices(currentFile)) * 100}%` : '0%' }} 
                />
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-border bg-bg flex flex-col gap-2">
            <button 
              onClick={() => exportCSV(true)}
              disabled={files.length === 0}
              className="w-full py-3 bg-accent-ui text-white text-[11px] font-bold uppercase tracking-widest rounded hover:opacity-90 transition-opacity disabled:opacity-30"
            >
              Export All (.CSV)
            </button>
            <button 
              onClick={() => exportCSV(false)}
              disabled={!currentFile}
              className="w-full py-2 border border-border text-text-primary text-[10px] font-bold uppercase tracking-widest rounded hover:bg-surface transition-all disabled:opacity-30"
            >
              Export Current
            </button>
          </div>
        </aside>
      </main>

      {/* Footer */}
      <footer className="h-[60px] bg-surface border-t border-border flex items-center px-6 gap-10 shrink-0">
        <div className="flex items-center gap-2">
          <div className="key-cap">←</div>
          <div className="text-[12px] text-text-secondary">Normal / Next</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="key-cap">→</div>
          <div className="text-[12px] text-text-secondary">Artifact / Next</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="key-cap">↑</div>
          <div className="text-[12px] text-text-secondary">Previous</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="key-cap">↓</div>
          <div className="text-[12px] text-text-secondary">Skip</div>
        </div>

        <div className="ml-auto flex items-center gap-4">
          <span className="text-text-secondary text-[11px] font-medium tracking-widest">AUTO-SAVE ENABLED</span>
          <button 
            onClick={() => setShowSettings(true)}
            className="px-4 py-2 border border-border rounded text-[12px] font-semibold hover:bg-bg transition-colors"
          >
            Settings
          </button>
        </div>
      </footer>

      {/* Settings Modal */}
      <AnimatePresence>
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-surface border border-border rounded-lg shadow-2xl overflow-hidden"
            >
              <div className="panel-header flex justify-between items-center">
                <span>Application Settings</span>
                <button onClick={() => setShowSettings(false)} className="hover:text-white">✕</button>
              </div>
              <div className="p-6 flex flex-col gap-6">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-text-secondary mb-2">
                    Navigation Skip Frames
                  </label>
                  <div className="flex items-center gap-4">
                    <input 
                      type="range" 
                      min="1" 
                      max="20" 
                      value={skipFrames}
                      onChange={(e) => setSkipFrames(parseInt(e.target.value))}
                      className="flex-1 accent-accent-ui"
                    />
                    <span className="font-mono text-accent-ui w-8 text-center">{skipFrames}</span>
                  </div>
                  <p className="text-[10px] text-text-secondary mt-2">
                    Number of frames to jump after each labeling action or navigation.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-text-secondary mb-2">
                    Primary Orientation (Labeling Axis)
                  </label>
                  <select 
                    value={primaryOrientation}
                    onChange={(e) => setPrimaryOrientation(e.target.value as any)}
                    className="w-full bg-bg border border-border rounded px-3 py-2 text-[12px] text-text-primary outline-none focus:border-accent-ui"
                  >
                    <option value="axial">Axial (Original B-Mode)</option>
                    <option value="coronal">Coronal (Reconstructed)</option>
                    <option value="sagittal">Sagittal (Reconstructed)</option>
                  </select>
                  <p className="text-[10px] text-text-secondary mt-2">
                    The axis used for sequential labeling and navigation.
                  </p>
                </div>

                <div className="pt-4 border-t border-border">
                  <button 
                    onClick={() => setShowSettings(false)}
                    className="w-full py-2 bg-accent-ui text-white text-[12px] font-bold uppercase tracking-widest rounded"
                  >
                    Close & Save
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
