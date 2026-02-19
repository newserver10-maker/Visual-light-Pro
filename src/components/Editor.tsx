import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useDropzone, DropzoneOptions } from 'react-dropzone';
import { Play, Pause, Download, Upload, Layers, Wand2, Music, Image as ImageIcon, Type, Trash2, Copy, Check, Monitor, Smartphone, Maximize, Plus, X, Video, Sparkles, Snowflake, Zap } from 'lucide-react';
import { translations, Language } from '../i18n/locales';
import { getDesignAdvice, analyzeLoopFrame } from '../utils/aiService';
import { v4 as uuidv4 } from 'uuid';
import clsx from 'clsx';

interface EditorProps {
  lang: Language;
}

interface Layer {
  id: string;
  type: 'image' | 'video' | 'logo' | 'gif' | 'spectrum';
  src?: string;
  videoElement?: HTMLVideoElement; // Store video element reference
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  rotation: number;
  scale: number;
  shadow?: { blur: number; color: string; offset: number };
  filter?: { brightness: number; contrast: number; saturation: number };
  chromaKey?: { enabled: boolean; color: string; similarity: number; smoothness: number };
  visualizer?: { type: 'bar' | 'line' | 'circle' | 'wave'; color: string; thickness: number; barCount: number };
  effect?: 'none' | 'club' | 'sparkle' | 'snow';
}

interface AudioTrack {
  id: string;
  name: string;
  src: string;
  duration: number;
  loops: number;
  element?: HTMLAudioElement; // Store audio element reference
}

export default function Editor({ lang }: EditorProps) {
  const t = translations[lang];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  
  const [layers, setLayers] = useState<Layer[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  
  // AI State
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiAdvice, setAiAdvice] = useState('');
  const [activeTab, setActiveTab] = useState<'assets' | 'effects' | 'ai'>('assets');

  // Canvas State
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | 'original'>('16:9');
  const [canvasSize, setCanvasSize] = useState({ width: 1920, height: 1080 });

  // Audio Visualizer
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);

  const [isExporting, setIsExporting] = useState(false);

  // Particles for effects
  const particlesRef = useRef<any[]>([]);

  // Update Canvas Size based on Aspect Ratio
  useEffect(() => {
    if (aspectRatio === '16:9') setCanvasSize({ width: 1920, height: 1080 });
    else if (aspectRatio === '9:16') setCanvasSize({ width: 1080, height: 1920 });
  }, [aspectRatio]);

  // Calculate Total Duration and Track Intervals
  const getTrackIntervals = useCallback(() => {
    let currentStart = 0;
    return audioTracks.map(track => {
      const duration = track.duration * track.loops;
      const interval = {
        id: track.id,
        start: currentStart,
        end: currentStart + duration,
        track
      };
      currentStart += duration;
      return interval;
    });
  }, [audioTracks]);

  useEffect(() => {
      if (audioTracks.length === 0) {
          setTotalDuration(0);
          return;
      }
      const intervals = getTrackIntervals();
      const lastInterval = intervals[intervals.length - 1];
      setTotalDuration(lastInterval ? lastInterval.end : 0);
  }, [audioTracks, getTrackIntervals]);

  // Handle Global Play/Pause
  const togglePlay = () => {
      const playing = !isPlaying;
      setIsPlaying(playing);

      if (!playing) {
          // Pause all
          audioTracks.forEach(track => {
              if (track.element) track.element.pause();
          });
          layers.forEach(layer => {
              if (layer.type === 'video' && layer.videoElement) layer.videoElement.pause();
          });
      } else {
          // Resume Audio Context if needed
          if (audioContextRef.current?.state === 'suspended') {
              audioContextRef.current.resume();
          }
          // Video layers always play if global play is on (looping)
          layers.forEach(layer => {
            if (layer.type === 'video' && layer.videoElement) {
                layer.videoElement.play().catch(e => console.error("Video play failed", e));
            }
        });
      }
  };

  // Handle Seek
  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      setCurrentTime(time);
      
      // Sync Audio
      const intervals = getTrackIntervals();
      intervals.forEach(({ start, end, track }) => {
          if (track.element) {
              if (time >= start && time < end) {
                  track.element.currentTime = time - start;
              } else {
                  track.element.currentTime = 0;
              }
          }
      });

      // Sync Video Layers
      layers.forEach(layer => {
          if (layer.type === 'video' && layer.videoElement && layer.videoElement.duration) {
              layer.videoElement.currentTime = time % layer.videoElement.duration;
          }
      });
  };

  // Setup Audio Context for Visualizer (connect to first track for now or mix)
  useEffect(() => {
      if (audioTracks.length > 0 && audioTracks[0].element && !audioContextRef.current) {
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
          analyserRef.current = audioContextRef.current.createAnalyser();
          analyserRef.current.fftSize = 256;
          dataArrayRef.current = new Uint8Array(analyserRef.current.frequencyBinCount);
          
          // Connect FIRST track to visualizer for now. 
          // Real mixing requires more complex WebAudio graph management.
          try {
              sourceNodeRef.current = audioContextRef.current.createMediaElementSource(audioTracks[0].element);
              sourceNodeRef.current.connect(analyserRef.current);
              analyserRef.current.connect(audioContextRef.current.destination);
          } catch (e) {
              console.error("Audio graph setup error", e);
          }
      }
  }, [audioTracks]);

  // Drag & Drop Handlers
  const handleDrop = useCallback((acceptedFiles: File[], type: 'background' | 'logo' | 'gif' | 'audio') => {
    acceptedFiles.forEach((file) => {
      const url = URL.createObjectURL(file);
      
      if (type === 'audio') {
        const audio = document.createElement('audio');
        audio.onloadedmetadata = () => {
           setAudioTracks(prev => [...prev, {
             id: uuidv4(),
             name: file.name,
             src: url,
             duration: audio.duration,
             loops: 1,
             element: audio
           }]);
        };
        audio.src = url;
      } else {
        const isVideo = file.type.startsWith('video/');
        
        if (isVideo) {
            const video = document.createElement('video');
            video.loop = true;
            video.muted = true; // Mute background videos by default
            video.onloadedmetadata = () => {
                let width = video.videoWidth;
                let height = video.videoHeight;
                
                if (type === 'background') {
                     const scaleX = canvasSize.width / width;
                     const scaleY = canvasSize.height / height;
                     const scale = Math.max(scaleX, scaleY);
                     width = width * scale;
                     height = height * scale;
                } else if (width > 1000) {
                     const ratio = 1000 / width;
                     width = 1000;
                     height = height * ratio;
                }

                setLayers((prev) => [
                    ...prev,
                    {
                      id: uuidv4(),
                      type: 'video',
                      src: url,
                      videoElement: video,
                      x: canvasSize.width / 2 - width / 2,
                      y: canvasSize.height / 2 - height / 2,
                      width: width,
                      height: height,
                      opacity: 1,
                      rotation: 0,
                      scale: 1,
                      shadow: { blur: 0, color: '#000000', offset: 0 },
                      filter: { brightness: 100, contrast: 100, saturation: 100 },
                      chromaKey: { enabled: false, color: '#00ff00', similarity: 0.1, smoothness: 0.1 },
                      effect: 'none'
                    },
                  ]);
            };
            video.src = url;
        } else {
            const img = new Image();
            img.onload = () => {
              let width = img.width;
              let height = img.height;
              
              if (type === 'background') {
                   const scaleX = canvasSize.width / width;
                   const scaleY = canvasSize.height / height;
                   const scale = Math.max(scaleX, scaleY);
                   width = width * scale;
                   height = height * scale;
              } else if (width > 1000) {
                 const ratio = 1000 / width;
                 width = 1000;
                 height = height * ratio;
              }
    
              setLayers((prev) => [
                ...prev,
                {
                  id: uuidv4(),
                  type: type === 'background' ? 'image' : type,
                  src: url,
                  x: canvasSize.width / 2 - width / 2,
                  y: canvasSize.height / 2 - height / 2,
                  width: width,
                  height: height,
                  opacity: 1,
                  rotation: 0,
                  scale: 1,
                  shadow: { blur: 0, color: '#000000', offset: 0 },
                  filter: { brightness: 100, contrast: 100, saturation: 100 },
                  chromaKey: { enabled: false, color: '#00ff00', similarity: 0.1, smoothness: 0.1 },
                  effect: 'none'
                },
              ]);
            };
            img.src = url;
        }
      }
    });
  }, [canvasSize]);

  const addVisualizerLayer = () => {
      setLayers(prev => [...prev, {
          id: uuidv4(),
          type: 'spectrum',
          x: canvasSize.width / 2 - 400,
          y: canvasSize.height - 300,
          width: 800,
          height: 200,
          opacity: 1,
          rotation: 0,
          scale: 1,
          visualizer: { type: 'bar', color: '#ffffff', thickness: 2, barCount: 64 },
          effect: 'none'
      }]);
  };

  const currentTimeRef = useRef(0);
  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);

  // Draw Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let lastTime = performance.now();

    const render = (time: number) => {
      const deltaTime = (time - lastTime) / 1000;
      lastTime = time;

      // Update Timeline if playing
      if (isPlaying) {
          const newTime = currentTimeRef.current + deltaTime;
          currentTimeRef.current = newTime;
          setCurrentTime(newTime);

          // Audio Scheduler
          const intervals = getTrackIntervals();
          intervals.forEach(({ start, end, track }) => {
              if (!track.element) return;
              
              if (newTime >= start && newTime < end) {
                  if (track.element.paused) {
                      track.element.currentTime = newTime - start;
                      track.element.play().catch(e => {});
                  }
                  // Drift correction
                  if (Math.abs(track.element.currentTime - (newTime - start)) > 0.3) {
                       track.element.currentTime = newTime - start;
                  }
              } else {
                  if (!track.element.paused) {
                      track.element.pause();
                  }
              }
          });
      }

      // Clear canvas
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw Layers
      layers.forEach((layer) => {
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        
        // Apply Filters
        if (layer.filter) {
            ctx.filter = `brightness(${layer.filter.brightness}%) contrast(${layer.filter.contrast}%) saturate(${layer.filter.saturation}%)`;
        }
        
        // Apply Shadow
        if (layer.shadow && layer.shadow.blur > 0) {
            ctx.shadowBlur = layer.shadow.blur;
            ctx.shadowColor = layer.shadow.color;
            ctx.shadowOffsetX = layer.shadow.offset;
            ctx.shadowOffsetY = layer.shadow.offset;
        }

        // Translate to center of layer for rotation
        const centerX = layer.x + layer.width / 2;
        const centerY = layer.y + layer.height / 2;
        ctx.translate(centerX, centerY);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.translate(-centerX, -centerY);

        // Draw Content
        if (layer.type === 'video' && layer.videoElement) {
             try {
                 ctx.drawImage(layer.videoElement, layer.x, layer.y, layer.width, layer.height);
             } catch (e) { }
        } else if (layer.src) {
          const img = new Image();
          img.src = layer.src;
           try {
             ctx.drawImage(img, layer.x, layer.y, layer.width, layer.height);
           } catch (e) { }
        } else if (layer.type === 'spectrum' && layer.visualizer) {
            // Draw Visualizer (same logic as before)
            if (analyserRef.current && dataArrayRef.current) {
                analyserRef.current.getByteFrequencyData(dataArrayRef.current);
                const { type, color, thickness, barCount } = layer.visualizer;
                
                ctx.fillStyle = color;
                ctx.strokeStyle = color;
                ctx.lineWidth = thickness;

                const data = dataArrayRef.current;
                const step = Math.floor(data.length / barCount);

                if (type === 'bar') {
                    const barWidth = (layer.width / barCount) * 0.8;
                    for (let i = 0; i < barCount; i++) {
                        const value = data[i * step];
                        const percent = value / 255;
                        const barHeight = layer.height * percent;
                        ctx.fillRect(
                            layer.x + i * (layer.width / barCount),
                            layer.y + layer.height - barHeight,
                            barWidth,
                            barHeight
                        );
                    }
                } else if (type === 'line') {
                    ctx.beginPath();
                    for (let i = 0; i < barCount; i++) {
                        const value = data[i * step];
                        const percent = value / 255;
                        const x = layer.x + i * (layer.width / barCount);
                        const y = layer.y + layer.height - (layer.height * percent);
                        if (i === 0) ctx.moveTo(x, y);
                        else ctx.lineTo(x, y);
                    }
                    ctx.stroke();
                } else if (type === 'wave') {
                    ctx.beginPath();
                    const midY = layer.y + layer.height / 2;
                    for (let i = 0; i < barCount; i++) {
                        const value = data[i * step];
                        const percent = value / 255;
                        const x = layer.x + i * (layer.width / barCount);
                        const offset = (layer.height / 2) * percent;
                        if (i === 0) ctx.moveTo(x, midY - offset);
                        else ctx.lineTo(x, midY - offset);
                    }
                    ctx.stroke();
                } else if (type === 'circle') {
                    const radius = Math.min(layer.width, layer.height) / 3;
                    const cx = layer.x + layer.width / 2;
                    const cy = layer.y + layer.height / 2;
                    
                    for (let i = 0; i < barCount; i++) {
                        const value = data[i * step];
                        const percent = value / 255;
                        const angle = (i / barCount) * Math.PI * 2;
                        const barH = (layer.height / 2) * percent;
                        
                        const x1 = cx + Math.cos(angle) * radius;
                        const y1 = cy + Math.sin(angle) * radius;
                        const x2 = cx + Math.cos(angle) * (radius + barH);
                        const y2 = cy + Math.sin(angle) * (radius + barH);
                        
                        ctx.beginPath();
                        ctx.moveTo(x1, y1);
                        ctx.lineTo(x2, y2);
                        ctx.stroke();
                    }
                }
            } else {
                 // Placeholder
                ctx.strokeStyle = layer.visualizer.color;
                ctx.lineWidth = 2;
                ctx.strokeRect(layer.x, layer.y, layer.width, layer.height);
            }
        }
        
        // Special Effects Overlay
        if (layer.effect === 'club') {
            if (Math.random() > 0.8) {
                ctx.fillStyle = `rgba(255, 255, 255, ${Math.random() * 0.5})`;
                ctx.fillRect(layer.x, layer.y, layer.width, layer.height);
            }
        } else if (layer.effect === 'snow') {
             // Simple snow effect within layer bounds
             ctx.fillStyle = 'white';
             for(let i=0; i<10; i++) {
                 ctx.beginPath();
                 ctx.arc(
                     layer.x + Math.random() * layer.width,
                     layer.y + Math.random() * layer.height,
                     Math.random() * 3, 0, Math.PI*2
                 );
                 ctx.fill();
             }
        } else if (layer.effect === 'sparkle') {
             // Simple sparkle
             if (Math.random() > 0.9) {
                 const sx = layer.x + Math.random() * layer.width;
                 const sy = layer.y + Math.random() * layer.height;
                 ctx.fillStyle = 'white';
                 ctx.beginPath();
                 ctx.arc(sx, sy, 2, 0, Math.PI*2);
                 ctx.fill();
                 ctx.shadowBlur = 10;
                 ctx.shadowColor = 'white';
             }
        }

        // Selection outline
        if (selectedLayerId === layer.id) {
            ctx.strokeStyle = '#6366f1';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.strokeRect(layer.x, layer.y, layer.width, layer.height);
            ctx.setLineDash([]);
            
            // Draw resize handles
            ctx.fillStyle = '#6366f1';
            ctx.fillRect(layer.x + layer.width - 6, layer.y + layer.height - 6, 12, 12);
        }

        ctx.restore();
      });

      animationFrameId = requestAnimationFrame(render);
    };

    requestAnimationFrame(render);

    return () => cancelAnimationFrame(animationFrameId);
  }, [layers, isPlaying, selectedLayerId, getTrackIntervals]);



  const handleGetAiAdvice = async () => {
    const apiKey = localStorage.getItem('gemini_api_key');
    if (!apiKey) {
      alert(t.noApiKey);
      return;
    }
    setIsGenerating(true);
    try {
      const layoutData = {
          canvasSize,
          layers: layers.map(l => ({ type: l.type, x: l.x, y: l.y, width: l.width, height: l.height, opacity: l.opacity }))
      };
      const result = await getDesignAdvice(apiKey, layoutData);
      setAiAdvice(result || "No advice returned.");
    } catch (e) {
      console.error(e);
      alert(t.error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExport = async () => {
      // Fallback to MediaRecorder for now as ffmpeg.wasm requires headers not easily set in this env
      const canvas = canvasRef.current;
      if (!canvas) return;

      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'extreme-visualizer.webm';
          a.click();
      };

      recorder.start();
      // Play all audio tracks
      audioTracks.forEach(track => track.element?.play());
      
      // Record for 10 seconds or track duration
      setTimeout(() => {
          recorder.stop();
          audioTracks.forEach(track => track.element?.pause());
      }, 10000); 
      alert("Recording 10s preview (FFmpeg full export disabled in preview mode due to header restrictions)");
  };

  // Layer Controls
  const updateLayer = (id: string, updates: Partial<Layer>) => {
      setLayers(layers.map(l => l.id === id ? { ...l, ...updates } : l));
  };

  const deleteLayer = (id: string) => {
      setLayers(layers.filter(l => l.id !== id));
      setSelectedLayerId(null);
  };

  // Drag State
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const mouseX = (e.clientX - rect.left) * scaleX;
    const mouseY = (e.clientY - rect.top) * scaleY;

    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (
        mouseX >= layer.x &&
        mouseX <= layer.x + layer.width &&
        mouseY >= layer.y &&
        mouseY <= layer.y + layer.height
      ) {
        setSelectedLayerId(layer.id);
        setIsDragging(true);
        setDragOffset({
          x: mouseX - layer.x,
          y: mouseY - layer.y
        });
        return;
      }
    }
    setSelectedLayerId(null);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDragging || !selectedLayerId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mouseX = (e.clientX - rect.left) * scaleX;
    const mouseY = (e.clientY - rect.top) * scaleY;

    updateLayer(selectedLayerId, {
      x: mouseX - dragOffset.x,
      y: mouseY - dragOffset.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Dropzone Components
  const Zone = ({ type, label }: { type: 'background' | 'logo' | 'gif' | 'audio', label: string }) => {
      const accept = type === 'audio' 
          ? {'audio/*': []} 
          : type === 'background' 
              ? {'image/*': [], 'video/*': []} 
              : {'image/*': []};

      const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
          onDrop: (files) => handleDrop(files, type),
          accept
      } as unknown as DropzoneOptions);

      return (
          <div {...getRootProps()} className={clsx(
              "border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all",
              isDragActive ? "border-indigo-500 bg-indigo-500/10" : "border-zinc-800 hover:border-zinc-600 hover:bg-zinc-900"
          )}>
              <input {...getInputProps()} />
              <div className="flex flex-col items-center gap-2">
                  {type === 'audio' ? <Music size={20} className="text-zinc-400" /> : <ImageIcon size={20} className="text-zinc-400" />}
                  <span className="text-xs font-medium text-zinc-400">{label}</span>
              </div>
          </div>
      );
  };

  const copyTimeline = () => {
      let timelineText = "";
      let currentTime = 0;
      
      audioTracks.forEach((track) => {
          const minutes = Math.floor(currentTime / 60);
          const seconds = Math.floor(currentTime % 60);
          const timestamp = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
          timelineText += `${timestamp} ${track.name}\n`;
          currentTime += track.duration * track.loops;
      });
      
      navigator.clipboard.writeText(timelineText);
      alert("Timeline copied to clipboard!");
  };

  return (
    <div className="flex h-[calc(100vh-64px)] bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Left Sidebar: Assets */}
      <div className="w-72 border-r border-zinc-800 bg-zinc-900/50 flex flex-col overflow-y-auto">
          <div className="p-4 border-b border-zinc-800">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider mb-4">{t.importMedia}</h2>
              <div className="grid grid-cols-2 gap-3">
                  <Zone type="background" label={t.uploadZones.background} />
                  <Zone type="logo" label={t.uploadZones.logo} />
                  <Zone type="gif" label={t.uploadZones.gif} />
                  <Zone type="audio" label={t.uploadZones.audio} />
              </div>
              <button 
                onClick={addVisualizerLayer}
                className="w-full mt-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2"
              >
                <Plus size={14} />
                {t.addVisualizer}
              </button>
          </div>

          <div className="p-4">
              <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold text-white uppercase tracking-wider">{t.uploadZones.audio}</h2>
                  <button onClick={copyTimeline} className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
                      <Copy size={12} /> {t.timelineCopy}
                  </button>
              </div>
              <div className="space-y-2">
                  {audioTracks.map((track, idx) => (
                      <div key={track.id} className={clsx("p-3 rounded-lg border flex flex-col gap-2", "bg-zinc-900 border-zinc-800")}>
                          <div className="flex items-center justify-between">
                              <span className="text-xs font-medium truncate w-32">{track.name}</span>
                              <button onClick={() => setAudioTracks(audioTracks.filter(t => t.id !== track.id))} className="text-zinc-500 hover:text-red-400"><X size={14}/></button>
                          </div>
                          <div className="flex items-center gap-2">
                              <span className="text-[10px] text-zinc-500 uppercase">{t.loops}:</span>
                              <input 
                                type="number" min="1" max="50" 
                                value={track.loops} 
                                onChange={(e) => {
                                    const newTracks = [...audioTracks];
                                    newTracks[idx].loops = parseInt(e.target.value);
                                    setAudioTracks(newTracks);
                                }}
                                className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1 text-xs"
                              />
                              <span className="text-[10px] text-zinc-500 ml-auto">
                                  {Math.floor(track.duration * track.loops / 60)}:{(Math.floor(track.duration * track.loops) % 60).toString().padStart(2, '0')}
                              </span>
                          </div>
                      </div>
                  ))}
                  {audioTracks.length === 0 && <p className="text-xs text-zinc-500 text-center py-4">No audio tracks</p>}
              </div>
          </div>
      </div>

      {/* Main Canvas Area */}
      <div className="flex-1 flex flex-col bg-zinc-950 relative">
        {/* Toolbar */}
        <div className="h-12 border-b border-zinc-800 flex items-center justify-between px-4 bg-zinc-900/30">
            <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-500 uppercase font-medium mr-2">{t.aspectRatio}</span>
                <button onClick={() => setAspectRatio('16:9')} className={clsx("p-1.5 rounded hover:bg-zinc-800", aspectRatio === '16:9' ? "text-white bg-zinc-800" : "text-zinc-400")}><Monitor size={16} /></button>
                <button onClick={() => setAspectRatio('9:16')} className={clsx("p-1.5 rounded hover:bg-zinc-800", aspectRatio === '9:16' ? "text-white bg-zinc-800" : "text-zinc-400")}><Smartphone size={16} /></button>
            </div>
            <div className="flex items-center gap-2">
                 <span className="text-xs text-zinc-500">
                     {t.duration}: {Math.floor(totalDuration / 60)}:{(Math.floor(totalDuration) % 60).toString().padStart(2, '0')}
                 </span>
            </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-8 overflow-hidden bg-[#0a0a0a]">
          <div className="relative shadow-2xl shadow-black/80 ring-1 ring-white/10">
             <canvas
                ref={canvasRef}
                width={canvasSize.width}
                height={canvasSize.height}
                className="max-w-full max-h-[70vh] bg-black cursor-crosshair"
                style={{ aspectRatio: aspectRatio === '16:9' ? '16/9' : '9/16' }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
             />
          </div>
        </div>

        {/* Timeline / Playback */}
        <div className="h-24 border-t border-zinc-800 bg-zinc-900/80 backdrop-blur px-6 flex flex-col justify-center z-10">
            {/* Progress Bar */}
            <div className="w-full mb-3 flex items-center gap-3">
                <span className="text-[10px] text-zinc-400 font-mono w-10 text-right">
                    {Math.floor(currentTime / 60)}:{(Math.floor(currentTime) % 60).toString().padStart(2, '0')}
                </span>
                <input 
                    type="range" 
                    min="0" 
                    max={totalDuration || 100} 
                    value={currentTime} 
                    onChange={handleSeek}
                    className="flex-1 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
                <span className="text-[10px] text-zinc-400 font-mono w-10">
                    {Math.floor(totalDuration / 60)}:{(Math.floor(totalDuration) % 60).toString().padStart(2, '0')}
                </span>
            </div>

            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <button
                        onClick={togglePlay}
                        className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform"
                    >
                        {isPlaying ? <Pause fill="currentColor" size={18} /> : <Play fill="currentColor" size={18} className="ml-1" />}
                    </button>
                    <div className="flex flex-col">
                        <span className="text-sm font-medium text-zinc-200">
                            {audioTracks.length > 0 ? `${audioTracks.length} Tracks` : "No Audio"}
                        </span>
                    </div>
                </div>

                <button 
                    onClick={handleExport}
                    disabled={isExporting}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold shadow-lg shadow-indigo-500/20 transition-all"
                >
                    <Download size={16} />
                    {isExporting ? t.exporting : t.exportVideo}
                </button>
            </div>
        </div>
      </div>

      {/* Right Sidebar: Effects & AI */}
      <div className="w-80 border-l border-zinc-800 bg-zinc-900/50 flex flex-col overflow-y-auto">
          <div className="flex border-b border-zinc-800">
              <button onClick={() => setActiveTab('effects')} className={clsx("flex-1 py-3 text-xs font-bold uppercase tracking-wider", activeTab === 'effects' ? "text-white border-b-2 border-indigo-500" : "text-zinc-500")}>{t.effects.title}</button>
              <button onClick={() => setActiveTab('ai')} className={clsx("flex-1 py-3 text-xs font-bold uppercase tracking-wider", activeTab === 'ai' ? "text-white border-b-2 border-indigo-500" : "text-zinc-500")}>AI Advice</button>
          </div>

          <div className="p-4">
              {activeTab === 'effects' ? (
                  <div className="space-y-6">
                      {selectedLayerId ? (
                          <>
                              <div className="flex items-center justify-between mb-2">
                                  <h3 className="text-xs font-bold text-zinc-400 uppercase">Layer Properties</h3>
                                  <button onClick={() => deleteLayer(selectedLayerId)} className="text-red-400 hover:text-red-300 p-1 rounded hover:bg-red-400/10 transition-colors" title={t.deleteLayer}>
                                      <Trash2 size={14} />
                                  </button>
                              </div>

                              <div className="space-y-4">
                                  <h3 className="text-xs font-bold text-zinc-400 uppercase">Transform</h3>
                                  <div>
                                      <label className="text-xs text-zinc-500 mb-1 block">Opacity</label>
                                      <input type="range" min="0" max="1" step="0.1" value={layers.find(l => l.id === selectedLayerId)?.opacity || 1} onChange={(e) => updateLayer(selectedLayerId, { opacity: parseFloat(e.target.value) })} className="w-full accent-indigo-500" />
                                  </div>
                                  <div>
                                      <label className="text-xs text-zinc-500 mb-1 block">Scale</label>
                                      <input type="range" min="0.1" max="3" step="0.1" value={layers.find(l => l.id === selectedLayerId)?.scale || 1} onChange={(e) => {
                                          const l = layers.find(x => x.id === selectedLayerId);
                                          if(l) updateLayer(selectedLayerId, { width: l.width * (parseFloat(e.target.value)/l.scale), height: l.height * (parseFloat(e.target.value)/l.scale), scale: parseFloat(e.target.value) });
                                      }} className="w-full accent-indigo-500" />
                                  </div>
                                  <div>
                                      <label className="text-xs text-zinc-500 mb-1 block">Rotation</label>
                                      <input type="range" min="0" max="360" step="1" value={layers.find(l => l.id === selectedLayerId)?.rotation || 0} onChange={(e) => updateLayer(selectedLayerId, { rotation: parseInt(e.target.value) })} className="w-full accent-indigo-500" />
                                  </div>
                                  <div>
                                      <label className="text-xs text-zinc-500 mb-1 block">Width</label>
                                      <input type="range" min="50" max="1920" step="10" value={layers.find(l => l.id === selectedLayerId)?.width || 100} onChange={(e) => updateLayer(selectedLayerId, { width: parseInt(e.target.value) })} className="w-full accent-indigo-500" />
                                  </div>
                                  <div>
                                      <label className="text-xs text-zinc-500 mb-1 block">Height</label>
                                      <input type="range" min="50" max="1080" step="10" value={layers.find(l => l.id === selectedLayerId)?.height || 100} onChange={(e) => updateLayer(selectedLayerId, { height: parseInt(e.target.value) })} className="w-full accent-indigo-500" />
                                  </div>
                              </div>

                              <div className="h-px bg-zinc-800" />

                              {layers.find(l => l.id === selectedLayerId)?.type === 'spectrum' ? (
                                  <div className="space-y-4">
                                      <h3 className="text-xs font-bold text-zinc-400 uppercase">{t.visualizerSettings}</h3>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">Type</label>
                                          <select 
                                            value={layers.find(l => l.id === selectedLayerId)?.visualizer?.type}
                                            onChange={(e) => updateLayer(selectedLayerId, { visualizer: { ...layers.find(l => l.id === selectedLayerId)?.visualizer!, type: e.target.value as any } })}
                                            className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-200"
                                          >
                                              <option value="bar">{t.visualizerTypes.bar}</option>
                                              <option value="line">{t.visualizerTypes.line}</option>
                                              <option value="circle">{t.visualizerTypes.circle}</option>
                                              <option value="wave">{t.visualizerTypes.wave}</option>
                                          </select>
                                      </div>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.color}</label>
                                          <input type="color" value={layers.find(l => l.id === selectedLayerId)?.visualizer?.color} onChange={(e) => updateLayer(selectedLayerId, { visualizer: { ...layers.find(l => l.id === selectedLayerId)?.visualizer!, color: e.target.value } })} className="w-full h-8 bg-transparent cursor-pointer" />
                                      </div>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.thickness}</label>
                                          <input type="range" min="1" max="20" value={layers.find(l => l.id === selectedLayerId)?.visualizer?.thickness} onChange={(e) => updateLayer(selectedLayerId, { visualizer: { ...layers.find(l => l.id === selectedLayerId)?.visualizer!, thickness: parseInt(e.target.value) } })} className="w-full accent-indigo-500" />
                                      </div>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.barCount}</label>
                                          <input type="range" min="16" max="256" step="16" value={layers.find(l => l.id === selectedLayerId)?.visualizer?.barCount} onChange={(e) => updateLayer(selectedLayerId, { visualizer: { ...layers.find(l => l.id === selectedLayerId)?.visualizer!, barCount: parseInt(e.target.value) } })} className="w-full accent-indigo-500" />
                                      </div>
                                  </div>
                              ) : (
                                  <div className="space-y-4">
                                      <h3 className="text-xs font-bold text-zinc-400 uppercase">{t.effects.title}</h3>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.effects.brightness}</label>
                                          <input type="range" min="0" max="200" value={layers.find(l => l.id === selectedLayerId)?.filter?.brightness || 100} onChange={(e) => updateLayer(selectedLayerId, { filter: { ...layers.find(l => l.id === selectedLayerId)?.filter!, brightness: parseInt(e.target.value) } })} className="w-full accent-indigo-500" />
                                      </div>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.effects.contrast}</label>
                                          <input type="range" min="0" max="200" value={layers.find(l => l.id === selectedLayerId)?.filter?.contrast || 100} onChange={(e) => updateLayer(selectedLayerId, { filter: { ...layers.find(l => l.id === selectedLayerId)?.filter!, contrast: parseInt(e.target.value) } })} className="w-full accent-indigo-500" />
                                      </div>
                                      <div>
                                          <label className="text-xs text-zinc-500 mb-1 block">{t.effects.shadow}</label>
                                          <input type="range" min="0" max="50" value={layers.find(l => l.id === selectedLayerId)?.shadow?.blur || 0} onChange={(e) => updateLayer(selectedLayerId, { shadow: { ...layers.find(l => l.id === selectedLayerId)?.shadow!, blur: parseInt(e.target.value), color: '#000000', offset: 10 } })} className="w-full accent-indigo-500" />
                                      </div>
                                      
                                      <div className="h-px bg-zinc-800" />
                                      
                                      <h3 className="text-xs font-bold text-zinc-400 uppercase">{t.effects.special}</h3>
                                      <div className="grid grid-cols-2 gap-2">
                                          <button 
                                            onClick={() => updateLayer(selectedLayerId, { effect: 'none' })}
                                            className={clsx("p-2 rounded text-xs border", layers.find(l => l.id === selectedLayerId)?.effect === 'none' ? "border-indigo-500 bg-indigo-500/20 text-white" : "border-zinc-700 bg-zinc-800 text-zinc-400")}
                                          >
                                              {t.effects.none}
                                          </button>
                                          <button 
                                            onClick={() => updateLayer(selectedLayerId, { effect: 'club' })}
                                            className={clsx("p-2 rounded text-xs border flex items-center justify-center gap-1", layers.find(l => l.id === selectedLayerId)?.effect === 'club' ? "border-indigo-500 bg-indigo-500/20 text-white" : "border-zinc-700 bg-zinc-800 text-zinc-400")}
                                          >
                                              <Zap size={12} /> {t.effects.club}
                                          </button>
                                          <button 
                                            onClick={() => updateLayer(selectedLayerId, { effect: 'sparkle' })}
                                            className={clsx("p-2 rounded text-xs border flex items-center justify-center gap-1", layers.find(l => l.id === selectedLayerId)?.effect === 'sparkle' ? "border-indigo-500 bg-indigo-500/20 text-white" : "border-zinc-700 bg-zinc-800 text-zinc-400")}
                                          >
                                              <Sparkles size={12} /> {t.effects.sparkle}
                                          </button>
                                          <button 
                                            onClick={() => updateLayer(selectedLayerId, { effect: 'snow' })}
                                            className={clsx("p-2 rounded text-xs border flex items-center justify-center gap-1", layers.find(l => l.id === selectedLayerId)?.effect === 'snow' ? "border-indigo-500 bg-indigo-500/20 text-white" : "border-zinc-700 bg-zinc-800 text-zinc-400")}
                                          >
                                              <Snowflake size={12} /> {t.effects.snow}
                                          </button>
                                      </div>

                                      <div className="h-px bg-zinc-800" />
                                      
                                      <h3 className="text-xs font-bold text-zinc-400 uppercase">{t.effects.chroma}</h3>
                                      <div className="flex items-center gap-2">
                                          <input type="checkbox" checked={layers.find(l => l.id === selectedLayerId)?.chromaKey?.enabled || false} onChange={(e) => updateLayer(selectedLayerId, { chromaKey: { ...layers.find(l => l.id === selectedLayerId)?.chromaKey!, enabled: e.target.checked } })} className="accent-indigo-500" />
                                          <label className="text-xs text-zinc-500">{t.chromaKey.enable}</label>
                                      </div>
                                      {layers.find(l => l.id === selectedLayerId)?.chromaKey?.enabled && (
                                          <>
                                              <div>
                                                  <label className="text-xs text-zinc-500 mb-1 block">{t.chromaKey.color}</label>
                                                  <input type="color" value={layers.find(l => l.id === selectedLayerId)?.chromaKey?.color} onChange={(e) => updateLayer(selectedLayerId, { chromaKey: { ...layers.find(l => l.id === selectedLayerId)?.chromaKey!, color: e.target.value } })} className="w-full h-8 bg-transparent cursor-pointer" />
                                              </div>
                                              <div>
                                                  <label className="text-xs text-zinc-500 mb-1 block">{t.chromaKey.similarity}</label>
                                                  <input type="range" min="0" max="1" step="0.01" value={layers.find(l => l.id === selectedLayerId)?.chromaKey?.similarity} onChange={(e) => updateLayer(selectedLayerId, { chromaKey: { ...layers.find(l => l.id === selectedLayerId)?.chromaKey!, similarity: parseFloat(e.target.value) } })} className="w-full accent-indigo-500" />
                                              </div>
                                          </>
                                      )}
                                  </div>
                              )}
                          </>
                      ) : (
                          <div className="text-center py-8 text-zinc-500 text-xs">
                              Select a layer to edit effects
                          </div>
                      )}
                  </div>
              ) : (
                  <div className="space-y-4">
                      <div className="bg-indigo-500/10 p-4 rounded-xl border border-indigo-500/20">
                          <h3 className="text-sm font-bold text-indigo-300 mb-2">AI Design Advice</h3>
                          <p className="text-xs text-zinc-400 mb-4">
                              Get professional feedback on your composition using Gemini Vision.
                          </p>
                          <button onClick={handleGetAiAdvice} disabled={isGenerating} className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2">
                              <Wand2 size={14} />
                              {isGenerating ? t.analyzing : "Analyze Layout"}
                          </button>
                      </div>
                      
                      {aiAdvice && (
                          <div className="p-4 bg-zinc-900 rounded-xl border border-zinc-800 text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                              {aiAdvice}
                          </div>
                      )}
                  </div>
              )}
          </div>
      </div>
    </div>
  );
}
