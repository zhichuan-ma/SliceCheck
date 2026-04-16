# SliceCheck (v1.1.0)

**SliceCheck** is a lightweight, high-performance medical image annotation tool designed for NIfTI volumes. It is optimized for rapid slice-by-slice labeling of 3D datasets (such as ABUS, CT, or MRI), featuring single-view MPR switching, contrast enhancement, and an efficient keyboard-driven workflow.

## ✨ Key Features

- **Single-View MPR Mode**: Focused display for Axial, Coronal, or Sagittal planes to maximize the visual workspace.
- **High-Efficiency Workflow**: Use arrow keys for instant labeling (Normal/Artifact) and rapid slice navigation.
- **Batch Processing**: Load entire folders or multiple `.nii` / `.nii.gz` files simultaneously.
- **Contrast EQ**: Built-in Histogram Equalization to reveal details in low-contrast regions.
- **Dynamic Dimension Mapping**: Perfectly adapts to various data shapes (e.g., [1273, 350, 500]) with automatic slice counting.
- **Data Export**: One-click CSV export including Patient ID, 3D spatial coordinates (X, Y, Z), and labels.

## 🚀 Quick Start

### Development Setup
```bash
# Install dependencies
npm install

# Run in development mode
npm run dev
```

### Build Executable (Windows x64)

```
# Compile frontend code
npm run build

# Package Electron application
npx electron-builder --win --x64
```

## ⌨️ Keyboard Shortcuts

| Key                 | Action                                   |
| ------------------- | ---------------------------------------- |
| **← (Left Arrow)**  | Label as **Normal (0)** & Go to Next     |
| **→ (Right Arrow)** | Label as **Artifact (1)** & Go to Next   |
| **↑ (Up Arrow)**    | Previous Slice (based on Skip setting)   |
| **↓ (Down Arrow)**  | Next Slice (based on Skip setting)       |
| **Mouse Click**     | Adjust 3D coordinate center on the image |

## 📂 Data Specifications

- **Input Format**: .nii, .nii.gz (NIfTI-1)
- **Output Format**: CSV fileColumns: Patient_ID, X_Idx, Y_Idx, Z_Idx, Label
- **Default View**: Coronal

## 🛠️ Settings

In the **Settings** panel at the bottom, you can:

1. Change the **Primary Orientation** (Axial / Coronal / Sagittal).
2. Adjust **Skip Frames** to increase navigation speed for large volumes.
