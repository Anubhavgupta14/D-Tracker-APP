# Third-party models in this module

`android/src/main/assets/openwakeword/` contains models from **openWakeWord**
by David Scripka (https://github.com/dscripka/openWakeWord), release v0.5.1:

- `melspectrogram.onnx`, `embedding_model.onnx`: the shared feature models. The embedding
  model re-implements Google's `speech_embedding` (Apache-2.0).
- `hey_jarvis.onnx` (`hey_jarvis_v0.1.onnx` upstream): the "Hey Jarvis" wake-word model.

The pre-trained openWakeWord models are licensed under Creative Commons
Attribution-NonCommercial-ShareAlike 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/).
They are used here unmodified, in a private, non-commercial app. openWakeWord's code is
Apache-2.0; the detector in this module is our own Kotlin port of its streaming pipeline.

SHA-256 of the files as downloaded:
- melspectrogram.onnx  ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f
- embedding_model.onnx 70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f
- hey_jarvis.onnx      94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb
