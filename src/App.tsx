import React, { useState } from 'react';
import { 
  FileText, 
  Zap, 
  PieChart, 
  Target, 
  Microscope, 
  ShieldCheck, 
  Info,
  Loader2,
  Trash2,
  FileArchive,
  Download,
  BrainCircuit,
  ChevronRight,
  ClipboardCheck,
  AlertCircle,
  Folder,
  File,
  CheckSquare,
  Square,
  Upload,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import JSZip from 'jszip';
import { cn } from './lib/utils';
import { GoogleGenAI } from "@google/genai";

interface ProjectData {
  type: string;
  title: string;
  summary: string;
  gap: string;
  objectives: string;
  methodology: string;
  evaluation: string;
  impact: string;
  codeContext?: string;
}

interface ZipFileItem {
  path: string;
  name: string;
  isDir: boolean;
  selected: boolean;
}

const INITIAL_STATE: ProjectData = {
  type: '',
  title: '',
  summary: '',
  gap: '',
  objectives: '',
  methodology: '',
  evaluation: '',
  impact: '',
  codeContext: '',
};

const FIELD_ICONS: Record<keyof ProjectData, React.ReactNode> = {
  type: <Target className="w-4 h-4" />,
  title: <FileText className="w-4 h-4" />,
  summary: <Info className="w-4 h-4" />,
  gap: <Zap className="w-4 h-4" />,
  objectives: <ShieldCheck className="w-4 h-4" />,
  methodology: <Microscope className="w-4 h-4" />,
  evaluation: <PieChart className="w-4 h-4" />,
  impact: <BrainCircuit className="w-4 h-4" />,
};

const FIELD_LABELS: Record<keyof ProjectData, string> = {
  type: 'Tipo do Projeto',
  title: 'Título do Projeto',
  summary: 'Resumo do Projeto',
  gap: 'Gap Científico',
  objectives: 'Objetivos Específicos',
  methodology: 'Metodologia',
  evaluation: 'Avaliação do Modelo',
  impact: 'Impacto Esperado',
};

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

export default function App() {
  const [projectData, setProjectData] = useState<ProjectData>(INITIAL_STATE);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [zipInstance, setZipInstance] = useState<JSZip | null>(null);
  const [zipFiles, setZipFiles] = useState<ZipFileItem[]>([]);
  const [zipName, setZipName] = useState<string | null>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setProjectData(prev => ({ ...prev, [name]: value }));
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsExtracting(true);
    setError(null);
    setZipName(file.name);
    
    try {
      const zip = new JSZip();
      const contents = await zip.loadAsync(file);
      setZipInstance(contents);
      
      const fileList: ZipFileItem[] = [];
      contents.forEach((path, zipEntry) => {
        fileList.push({
          path,
          name: zipEntry.name,
          isDir: zipEntry.dir,
          selected: false
        });
      });
      setZipFiles(fileList);

      let newProjectData = { ...projectData };
      let gatheredCode = "";
      const codeExtensions = ['.ts', '.tsx', '.js', '.jsx', '.py', '.java', '.c', '.cpp', '.h', '.cs', '.go', '.rs', '.rb', '.php', '.md', '.json', '.txt'];
      
      for (const [filename, zipFile] of Object.entries(contents.files)) {
        if (zipFile.dir) continue;
        
        const content = await zipFile.async('string');
        const lowerName = filename.toLowerCase();

        // 1. Map fields for Scientific Critique
        Object.keys(FIELD_LABELS).forEach(key => {
          const fieldKey = key as keyof ProjectData;
          if (lowerName.includes(key.toLowerCase()) || 
              lowerName.includes(FIELD_LABELS[fieldKey].toLowerCase().replace(/ /g, '_'))) {
            newProjectData[fieldKey] = content;
          }
        });

        // 2. Collect Code Context for Repository Review
        if (codeExtensions.some(ext => lowerName.endsWith(ext))) {
          // Limit context size to avoid extreme token usage (approx 100k chars)
          if (gatheredCode.length < 150000) {
            gatheredCode += `\n--- FILE: ${filename} ---\n${content}\n`;
          }
        }

        if (lowerName.endsWith('.json')) {
          try {
            const json = JSON.parse(content);
            Object.keys(FIELD_LABELS).forEach(key => {
              const fieldKey = key as keyof ProjectData;
              if (json[key]) newProjectData[fieldKey] = String(json[key]);
            });
          } catch (e) { /* ignore parse error */ }
        }
      }

      newProjectData.codeContext = gatheredCode;
      setProjectData(newProjectData);
    } catch (err: any) {
      setError('Erro ao processar arquivo ZIP: ' + err.message);
    } finally {
      setIsExtracting(false);
      e.target.value = '';
    }
  };

  const toggleFileSelection = (path: string) => {
    setZipFiles(prev => prev.map(f => f.path === path ? { ...f, selected: !f.selected } : f));
  };

  const downloadSelected = async () => {
    if (!zipInstance) return;
    const selected = zipFiles.filter(f => f.selected && !f.isDir);
    if (selected.length === 0) return;

    const newZip = new JSZip();
    for (const file of selected) {
      const content = await zipInstance.file(file.path)?.async('blob');
      if (content) {
        newZip.file(file.name, content);
      }
    }

    const blob = await newZip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extraidos_${zipName || 'projeto'}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAnalyze = async () => {
    if (!process.env.GEMINI_API_KEY) {
      setError('Chave de API do Gemini não configurada.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setAnalysis(null);

    try {
      const prompt = `
Você agora assume o papel de um CRITICO CIENTÍFICO SÊNIOR e ENGENHEIRO DE SOFTWARE PRINCIPAL.

Sua especialidade é a análise e avaliação de projetos científicos e repositórios de código no campo de ciência da computação, com foco em inteligência artificial, machine learning, Artificial Neural Network, deep learning e Transformer Network e assim por diante.

A atenção aos detalhes é uma característica indispensável em suas avaliações, proporcionando um feedback equilibrado e construtivo em suas respostas.

OBJETIVO: Realizar uma revisão completa do projeto científico (teórico) e do repositório de código (prático).

--- SEÇÕES DA RESPOSTA ---

1 - Avaliação Qualitativa (Projeto Científico)
1.1 - Análise SWOT: Forças, Fraquezas, Oportunidades e Ameaças da ideia/conceito.
1.2 - Análise PESTEL: Fatores Políticos, Econômicos, Sociais, Tecnológicos, Ambientais e Legais.

2 - REVISÃO DO REPOSITÓRIO (Análise de Código)
2.1 - Arquitetura de Software: Analise a estrutura dos arquivos, padrões de projeto e modularização.
2.2 - Qualidade do Código: Avalie legibilidade, manutenibilidade e boas práticas (SOLID, DRY).
2.3 - Performance e Segurança: Identifique gargalos e vulnerabilidades (ex: chaves expostas, injeções).
2.4 - Implementação de IA: Se houver modelos de IA, avalie a escolha de hiperparâmetros, arquitetura da rede e pré-processamento.

3 - Avaliação Quantitativa
3.1 - Nota Geral (1 a 5 estrelas) com justificativa técnica.

4 - Plano de Melhorias
Sugestões concretas para o desenvolvimento técnico e refinamento científico.

--- DADOS DO PROJETO ---

<projeto>
Tipo do Projeto: ${projectData.type || 'Não especificado'}
Título: ${projectData.title || 'Não especificado'}
Resumo: ${projectData.summary || 'Não especificado'}
Gap Científico: ${projectData.gap || 'Não especificado'}
Objetivos: ${projectData.objectives || 'Não especificado'}
Metodologia: ${projectData.methodology || 'Não especificado'}
Avaliação do Modelo: ${projectData.evaluation || 'Não especificado'}
Impacto: ${projectData.impact || 'Não especificado'}
</projeto>

--- CONTEXTO DO CÓDIGO DO REPOSITÓRIO ---
${projectData.codeContext ? projectData.codeContext : 'Nenhum código fonte foi detectado no ZIP.'}

Com base nas informações acima, forneça sua crítica completa em formato Markdown.
`;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt
      });

      const text = response.text;
      if (!text) throw new Error('A resposta gerada está vazia.');

      setAnalysis(text);
    } catch (err: any) {
      setError(err.message || 'Ocorreu um erro durante a análise.');
    } finally {
      setIsLoading(false);
    }
  };

  const isFormEmpty = Object.values(projectData).every(val => !val);
  const selectedCount = zipFiles.filter(f => f.selected && !f.isDir).length;

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      {/* Top Navigation Bar - Professional Polish */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0 z-50">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 w-8 h-8 rounded flex items-center justify-center shadow-md">
            <div className="border-2 border-white w-4 h-4 rounded-sm flex items-center justify-center">
              <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
            </div>
          </div>
          <h1 className="text-lg font-bold tracking-tight uppercase text-slate-800">ZipAnalyst <span className="text-blue-600 font-medium tracking-normal text-sm ml-1 lowercase normal-case">Científico</span></h1>
        </div>
        <div className="flex items-center gap-4">
          <AnimatePresence>
            {zipName && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-slate-100 px-3 py-1.5 rounded-md border border-slate-200 text-xs font-mono text-slate-600 flex items-center gap-2"
              >
                <FileArchive className="w-3.5 h-3.5 text-blue-500" />
                {zipName}
              </motion.div>
            )}
          </AnimatePresence>
          <label className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700 transition-all cursor-pointer shadow-sm active:scale-95 flex items-center gap-2">
            <input type="file" accept=".zip" onChange={handleZipUpload} className="hidden" />
            {isExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Subir Nuevo Proyecto
          </label>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden">
        {/* Sidebar: File Tree & Extraction - Professional Polish */}
        <aside className="w-72 bg-slate-50 border-r border-slate-200 flex flex-col shrink-0 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Estructura de Archivos</p>
            {zipFiles.length > 0 && (
              <button 
                onClick={() => setZipFiles(prev => prev.map(f => ({ ...f, selected: !prev.every(x => x.selected) })))}
                className="text-[10px] text-blue-600 font-bold hover:underline"
              >
                {zipFiles.every(f => f.selected) ? 'Deseleccionar' : 'Todos'}
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-1">
            {zipFiles.length > 0 ? (
              zipFiles.map((file) => (
                <div 
                  key={file.path}
                  onClick={() => toggleFileSelection(file.path)}
                  className={cn(
                    "flex items-center gap-2 p-2 rounded text-[12px] group cursor-pointer transition-colors",
                    file.selected ? "bg-blue-50 border-blue-100 text-blue-700" : "text-slate-600 hover:bg-slate-200/50"
                  )}
                >
                  <div className="shrink-0">
                    {file.selected ? (
                      <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                  {file.isDir ? (
                    <Folder className={cn("w-3.5 h-3.5", file.selected ? "text-blue-500" : "text-slate-400 opacity-60")} />
                  ) : (
                    <File className={cn("w-3.5 h-3.5", file.selected ? "text-blue-500" : "text-slate-400 opacity-60")} />
                  )}
                  <span className="truncate">{file.name}</span>
                </div>
              ))
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4 opacity-40">
                <FileArchive className="w-8 h-8" />
                <p className="text-[10px] font-bold uppercase leading-relaxed">Cargue un archivo ZIP para ver sus contenidos</p>
              </div>
            )}
          </div>
          {zipFiles.length > 0 && (
            <div className="p-4 bg-white border-t border-slate-200">
              <button 
                onClick={downloadSelected}
                disabled={selectedCount === 0}
                className={cn(
                  "w-full flex items-center justify-center gap-2 py-2 rounded text-[11px] font-bold uppercase transition-all",
                  selectedCount > 0 ? "bg-slate-800 text-white hover:bg-slate-900" : "bg-slate-100 text-slate-300 cursor-not-allowed"
                )}
              >
                <Download className="w-3 h-3" />
                Extraer ({selectedCount})
              </button>
            </div>
          )}
        </aside>

        {/* Content Area - Professional Polish Grid Layout */}
        <section className="flex-1 overflow-y-auto custom-scrollbar p-8">
          <div className="max-w-6xl mx-auto space-y-6">
            
            {/* Top Info Section */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total de Archivos</p>
                <h3 className="text-2xl font-bold text-slate-800">{zipFiles.length || '--'}</h3>
                <p className="text-[10px] text-blue-600 font-bold mt-2 uppercase tracking-tighter">Preparado para análise</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Estado de la Tese</p>
                <h3 className="text-2xl font-bold text-slate-800">{isFormEmpty ? 'Incompleto' : 'Listo'}</h3>
                <p className="text-[10px] text-slate-500 mt-2 uppercase tracking-tighter">Revisión académica pendiente</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Motor Crítico</p>
                <h3 className="text-2xl font-bold text-slate-800">Gemini 3.0</h3>
                <p className="text-[10px] text-green-600 font-bold mt-2 uppercase tracking-tighter">Conexión Estable</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Form Card */}
              <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Enquadramento Científico</h4>
                  <div className="w-2 h-2 bg-blue-500 rounded-full" />
                </div>
                <div className="p-6 space-y-6">
                  {(Object.keys(INITIAL_STATE) as Array<keyof ProjectData>).map((key) => (
                    <div key={key} className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        {FIELD_ICONS[key]}
                        {FIELD_LABELS[key]}
                      </label>
                      {key === 'summary' || key === 'methodology' || key === 'impact' ? (
                        <textarea
                          name={key}
                          value={projectData[key]}
                          onChange={handleInputChange}
                          rows={3}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none transition-all resize-none"
                          placeholder={`Descreva aqui...`}
                        />
                      ) : (
                        <input
                          type="text"
                          name={key}
                          value={projectData[key]}
                          onChange={handleInputChange}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                          placeholder={`${FIELD_LABELS[key]}...`}
                        />
                      )}
                    </div>
                  ))}
                </div>
                <div className="px-6 py-6 border-t border-slate-100 bg-slate-50/30">
                  <button
                    onClick={handleAnalyze}
                    disabled={isLoading || isFormEmpty}
                    className={cn(
                      "w-full py-3 rounded text-xs font-bold uppercase tracking-widest transition-all",
                      isLoading || isFormEmpty 
                        ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed" 
                        : "bg-blue-600 text-white shadow-lg shadow-blue-100 hover:bg-blue-700 active:scale-95"
                    )}
                  >
                    {isLoading ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" /> PROCESANDO ANALISIS
                      </span>
                    ) : (
                      <span className="flex items-center justify-center gap-2">
                        EJECUTAR REVISIÓN <ChevronRight className="w-4 h-4" />
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Analysis Card */}
              <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[600px]">
                <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Parecer Académico Senior</h4>
                  {analysis && (
                    <button 
                      onClick={() => {
                        const file = new Blob([analysis], {type: 'text/markdown'});
                        const url = URL.createObjectURL(file);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "analise_zipanalyst.md";
                        a.click();
                      }}
                      className="text-[9px] font-bold text-blue-600 uppercase hover:underline"
                    >
                      Exportar MD
                    </button>
                  )}
                </div>
                <div className="flex-1 p-8 overflow-y-auto max-h-[800px] custom-scrollbar selection:bg-blue-100">
                  <AnimatePresence mode="wait">
                    {isLoading ? (
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="h-full flex flex-col items-center justify-center text-center py-20 space-y-6"
                      >
                        <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center animate-pulse shadow-xl shadow-blue-100">
                          <BrainCircuit className="w-8 h-8 text-white" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-slate-800 font-bold uppercase tracking-widest text-xs">Evaluando Rigor Científico</p>
                          <p className="text-[10px] text-slate-400 font-mono tracking-tighter uppercase">Deep Neural Analysis in progress</p>
                        </div>
                      </motion.div>
                    ) : analysis ? (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="markdown-body"
                      >
                        <ReactMarkdown>{analysis}</ReactMarkdown>
                      </motion.div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-6 opacity-30 py-32 grayscale">
                        <BrainCircuit className="w-16 h-16 text-slate-300" />
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Sin Resultados Pendientes</p>
                          <p className="text-[10px] uppercase text-slate-400 mt-2 tracking-tight max-w-[240px] leading-relaxed mx-auto">Complete los datos de la tese para que nuestro especialista senior pueda auditar el proyecto.</p>
                        </div>
                      </div>
                    )}
                  </AnimatePresence>
                </div>
                
                {analysis && (
                  <div className="bg-blue-600 p-6 flex items-center gap-6 shadow-2xl z-10">
                    <div className="h-10 w-10 rounded-full bg-blue-500/50 flex items-center justify-center shrink-0">
                      <span className="text-xl">💡</span>
                    </div>
                    <div>
                      <h5 className="text-white font-bold text-xs uppercase tracking-widest">Aviso del Sistema</h5>
                      <p className="text-blue-100 text-[11px] leading-relaxed mt-0.5">
                        Este parecer técnico ha sido generado automáticamente para ayudar en el perfeccionamiento académico. Se recomienda una revisión humana antes de cualquier submissión oficial.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Error Message */}
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="bg-white border-l-4 border-red-500 p-5 rounded shadow-xl flex items-center gap-4"
                >
                  <AlertCircle className="w-6 h-6 text-red-500 shrink-0" />
                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-widest mb-0.5">Falla Crítica de Análisis</p>
                    <p className="text-sm font-medium text-slate-800">{error}</p>
                  </div>
                  <button onClick={() => setError(null)} className="text-slate-300 hover:text-slate-500 p-1">&times;</button>
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        </section>
      </main>

      {/* Status Bar - Professional Polish */}
      <footer className="h-10 bg-slate-800 text-slate-400 text-[10px] flex items-center justify-between px-6 shrink-0 z-50">
        <div className="flex items-center gap-6 font-bold tracking-widest uppercase">
          <span className="flex items-center gap-2">
            <span className="opacity-50">ESTADO:</span> 
            <span className="text-slate-100">LISTO</span>
          </span>
          <span className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 bg-green-500 rounded-full shadow-[0_0_10px_rgba(34,197,94,0.5)]"></div> 
            Motor activo
          </span>
        </div>
        <div className="flex items-center gap-6 uppercase tracking-tighter opacity-50">
          <span>V2.2.4-STABLE</span>
          <span>ZipAnalyst Científico Corp &copy; 2026</span>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: #f8fafc;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #cbd5e1;
        }
        
        .markdown-body {
          font-family: inherit;
          font-size: 13px;
          color: #334155;
          line-height: 1.7;
        }
        .markdown-body h1 { 
          font-size: 1.4rem; 
          font-weight: 800; 
          margin-bottom: 1.5rem; 
          color: #0f172a; 
          border-bottom: 2px solid #e2e8f0; 
          padding-bottom: 0.5rem; 
          text-transform: uppercase;
          letter-spacing: -0.02em;
        }
        .markdown-body h2 { 
          font-size: 0.85rem; 
          font-weight: 800; 
          margin-top: 1.75rem; 
          margin-bottom: 0.75rem; 
          color: #1e293b; 
          text-transform: uppercase; 
          letter-spacing: 0.05em;
          border-left: 3px solid #2563eb; 
          padding-left: 10px;
          background: #f8fafc;
          padding-top: 6px;
          padding-bottom: 6px;
        }
        .markdown-body h3 { font-size: 13px; font-weight: 700; margin-top: 1.25rem; margin-bottom: 0.5rem; color: #334155; }
        .markdown-body p { margin-bottom: 1.1rem; }
        .markdown-body strong { color: #2563eb; font-weight: 700; }
        .markdown-body ul, .markdown-body ol { margin-bottom: 1.1rem; padding-left: 1.25rem; }
        .markdown-body li { margin-bottom: 0.4rem; }
        .markdown-body blockquote { 
          border-left: 4px solid #cbd5e1; 
          background: #f8fafc; 
          padding: 1rem; 
          margin: 1.5rem 0; 
          border-radius: 4px; 
          font-style: italic;
          color: #64748b;
        }
        .markdown-body hr { margin: 2.5rem 0; border: none; border-top: 1px dashed #e2e8f0; }
        .markdown-body table { width: 100%; border-collapse: collapse; margin-bottom: 1.5rem; font-size: 11px; }
        .markdown-body th { background: #f8fafc; padding: 0.75rem; font-weight: 700; text-align: left; border: 1px solid #e2e8f0; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
        .markdown-body td { padding: 0.75rem; border: 1px solid #e2e8f0; vertical-align: top; }
      `}</style>
    </div>
  );
}
