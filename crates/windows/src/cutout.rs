//! Finds the subject of a picture with a model file, run by the machine learning part of Windows. Nothing is sent anywhere.

use crate::{com, h, Result};
use std::path::Path;
use windows::core::{Interface, HSTRING};
use windows::AI::MachineLearning::*;

/// `input` holds a square picture as three planes. The answer has one value from 0 to 1 for each pixel.
// shortcut: runs on the processor only, about 4 seconds. Use the graphics chip when that is too slow
pub fn mask(model: &Path, input: &[f32], side: usize) -> Result<Vec<f32>> {
    com();
    let model = LearningModel::LoadFromFilePath(&h(&model.to_string_lossy()))
        .map_err(|e| format!("The cutout model could not be opened. It needs Windows 11 ({})", e.message()))?;
    let name =
        |f: windows_collections::IVectorView<ILearningModelFeatureDescriptor>| -> Result<HSTRING> { Ok(f.GetAt(0)?.Name()?) };
    let (from, to) = (name(model.InputFeatures()?)?, name(model.OutputFeatures()?)?);
    let session =
        LearningModelSession::CreateFromModelOnDevice(&model, &LearningModelDevice::Create(LearningModelDeviceKind::Cpu)?)?;
    let shape = windows_collections::IIterable::<i64>::from(vec![1, 3, side as i64, side as i64]);
    let binding = LearningModelBinding::CreateFromSession(&session)?;
    binding.Bind(&from, &TensorFloat::CreateFromArray(&shape, input)?)?;
    let answer = session.Evaluate(&binding, &HSTRING::new())?.Outputs()?.Lookup(&to)?.cast::<TensorFloat>()?.GetAsVectorView()?;
    let mut out = vec![0.0; answer.Size()? as usize];
    let got = answer.GetMany(0, &mut out)? as usize;
    let _ = (session.Close(), model.Close());
    if got != side * side {
        return Err("The cutout model gave an incomplete answer".into());
    }
    Ok(out)
}
