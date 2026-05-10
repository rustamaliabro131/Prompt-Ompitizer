/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Joyride, Step, STATUS } from 'react-joyride';
import { 
  Plus, 
  Send, 
  Copy, 
  Mic, 
  MicOff, 
  Settings2, 
  Zap, 
  History, 
  LogOut, 
  User, 
  Sparkles,
  RefreshCw,
  Globe,
  Mail,
  Check,
  ArrowRight,
  Trash2,
  Clock,
  Share2,
  X,
  ExternalLink,
  LayoutTemplate,
  MessageCircle,
  MessageSquare,
  Download
} from 'lucide-react';
import { auth, signInWithGoogle, db, handleFirestoreError, OperationType } from './lib/firebase';
import { useAuthState } from 'react-firebase-hooks/auth';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp,
  deleteDoc,
  doc,
  updateDoc,
  getDoc,
  setDoc,
  limit
} from 'firebase/firestore';
import { optimizePrompt, OptimizationOptions, suggestImprovements } from './services/geminiService';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { PROMPT_TEMPLATES, PromptTemplate } from './constants';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [user, loading] = useAuthState(auth);
  const [rawInput, setRawInput] = useState('');
  const [optimizedOutput, setOptimizedOutput] = useState('');
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [options, setOptions] = useState<OptimizationOptions>({
    tone: 'Professional',
    framework: 'TREI'
  });
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [activeTab, setActiveTab] = useState<'input' | 'output'>('input');
  const [outputTab, setOutputTab] = useState<'optimization' | 'feedback'>('optimization');
  
  // Feedback State
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackCategory, setFeedbackCategory] = useState('General Feedback');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [allFeedback, setAllFeedback] = useState<any[]>([]);
  const [feedbackView, setFeedbackView] = useState<'form' | 'list'>('form');
  
  // Filter & Sort State
  const [filterTone, setFilterTone] = useState<string>('All Tones');
  const [filterFramework, setFilterFramework] = useState<string>('All Frameworks');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [searchQuery, setSearchQuery] = useState('');
  const [currentPromptId, setCurrentPromptId] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [isSharedView, setIsSharedView] = useState(false);
  const [sharedPrompt, setSharedPrompt] = useState<any>(null);
  const [loadingShared, setLoadingShared] = useState(false);
  
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);

  // Profile State
  const [userProfile, setUserProfile] = useState<{ displayName: string; role: string; photoURL: string } | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');

  // Tour State
  const [runTour, setRunTour] = useState(false);
  const tourSteps: Step[] = [
    {
      target: '#tour-nav',
      content: 'Welcome to Prompt Optimizer! This is your control center for high-fidelity prompt engineering.',
    },
    {
      target: '#tour-input',
      content: 'Start here. Describe your intent in plain language. The Optimizer will handle the technical scaffolding.',
    },
    {
      target: '#tour-templates',
      content: 'Short on ideas? Use our Template Foundry for pre-engineered starting points.',
    },
    {
      target: '#tour-analyze',
      content: 'Use AI to analyze your draft and get actionable improvement hints.',
    },
    {
      target: '#tour-frameworks',
      content: 'Fine-tune the logic framework and acoustic tone to match your specific needs.',
    },
    {
      target: '#tour-optimize',
      content: 'Once ready, initiate the optimization sequence to generate a workspace-ready optimization blueprint.',
    },
    {
      target: '#tour-history',
      content: 'All your past blueprints are securely stored in the Vault History.',
    }
  ];

  const handleJoyrideCallback = (data: any) => {
    const { status } = data;
    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      setRunTour(false);
      localStorage.setItem('onboarding_completed', 'true');
    }
  };

  const startTour = () => {
    setRunTour(true);
  };
  
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const tourCompleted = localStorage.getItem('onboarding_completed');
    if (!tourCompleted && user) {
      setTimeout(() => setRunTour(true), 1500);
    }
  }, [user]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('shareId');
    if (shareId) {
      setIsSharedView(true);
      fetchSharedPrompt(shareId);
    }
  }, []);

  const fetchSharedPrompt = async (id: string) => {
    setLoadingShared(true);
    try {
      const docRef = doc(db, 'history', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists() && docSnap.data().isShared) {
        setSharedPrompt(docSnap.data());
      } else {
        console.error("Shared prompt not found or restricted");
      }
    } catch (error) {
      console.error("Error fetching shared prompt:", error);
    } finally {
      setLoadingShared(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      return;
    }

    const unsubscribe = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setUserProfile({
          displayName: data.displayName || user.displayName || 'Optimizer',
          role: data.role || 'Master Optimizer',
          photoURL: data.photoURL || user.photoURL || ''
        });
        setEditName(data.displayName || user.displayName || 'Optimizer');
        setEditRole(data.role || 'Master Optimizer');
      } else {
        // Initial setup for new user
        setUserProfile({
          displayName: user.displayName || 'Optimizer',
          role: 'Master Optimizer',
          photoURL: user.photoURL || ''
        });
        setEditName(user.displayName || 'Optimizer');
        setEditRole('Master Optimizer');
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    });

    return () => unsubscribe();
  }, [user]);

  const handleUpdateProfile = async () => {
    if (!user) return;
    try {
      await setDoc(doc(db, 'users', user.uid), {
        displayName: editName,
        role: editRole,
        updatedAt: serverTimestamp()
      }, { merge: true });
      setIsEditingProfile(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      setIsEditingProfile(false);
    }
  };

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'history'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setHistory(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'history');
    });

    return () => unsubscribe();
  }, [user]);

  const filteredHistory = history.filter(item => {
    const matchesTone = filterTone === 'All Tones' || item.tone === filterTone;
    const matchesFramework = filterFramework === 'All Frameworks' || item.framework === filterFramework;
    const matchesSearch = !searchQuery || 
                         item.rawInput.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         item.optimizedOutput.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTone && matchesFramework && matchesSearch;
  }).sort((a, b) => {
    const timeA = a.createdAt?.seconds || 0;
    const timeB = b.createdAt?.seconds || 0;
    return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && ('webkitSpeechRecognition' in window)) {
      const recognition = new (window as any).webkitSpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      
      recognition.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((result: any) => result[0])
          .map((result: any) => result.transcript)
          .join('');
        setRawInput(transcript);
      };

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const toggleListening = () => {
    if (!recognitionRef.current) return;

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
      } catch (err) {
        console.error("Speech recognition start failed:", err);
        setIsListening(false);
      }
    }
  };

  const handleOptimize = async () => {
    if (!rawInput.trim()) return;
    setIsOptimizing(true);
    try {
      const result = await optimizePrompt(rawInput, options);
      setOptimizedOutput(result);
      setActiveTab('output');

      if (user) {
        try {
          // If we have an activeThreadId, we calculate the next version
          let threadId = activeThreadId;
          let version = 1;

          if (threadId) {
            const versionsInThread = history.filter(h => h.threadId === threadId);
            const maxVersion = versionsInThread.reduce((max, h) => Math.max(max, h.version || 0), 0);
            version = maxVersion + 1;
          }

          const docRef = await addDoc(collection(db, 'history'), {
            userId: user.uid,
            threadId: threadId || null, // Will update below if null
            version,
            rawInput,
            optimizedOutput: result,
            tone: options.tone,
            framework: options.framework,
            createdAt: serverTimestamp(),
            isShared: false
          });

          // If this was the start of a thread, update itself to be the threadId
          if (!threadId) {
            await updateDoc(doc(db, 'history', docRef.id), {
              threadId: docRef.id
            });
            setActiveThreadId(docRef.id);
          }
          
          setCurrentPromptId(docRef.id);
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'history');
        }
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleClear = () => {
    setRawInput('');
    setOptimizedOutput('');
    setSuggestions([]);
    setCurrentPromptId(null);
    setActiveThreadId(null);
  };

  const handleSuggest = async () => {
    if (!rawInput.trim() || isSuggesting) return;
    setIsSuggesting(true);
    try {
      const hints = await suggestImprovements(rawInput);
      setSuggestions(hints);
    } catch (error) {
      console.error("Suggestion error:", error);
    } finally {
      setIsSuggesting(false);
    }
  };

  const applyTemplate = (template: PromptTemplate) => {
    setRawInput(template.content);
    setShowTemplates(false);
  };

  const downloadAsTxt = () => {
    if (!optimizedOutput) return;
    const blob = new Blob([optimizedOutput], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `optimized-prompt-${currentPromptId || 'export'}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const shareToWhatsApp = () => {
    if (!shareUrl) return;
    const text = encodeURIComponent(`🔥 *Prompt Optimizer*
Transform your normal prompts into workspace-ready logic!

Check out my optimized prompt specification here:
${shareUrl}

🚀 Optimized via Prompt Optimizer by KWK Creatives`);
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  const handleShare = async () => {
    if (!currentPromptId) return;
    
    try {
      await updateDoc(doc(db, 'history', currentPromptId), {
        isShared: true
      });
      const url = `${window.location.origin}${window.location.pathname}?shareId=${currentPromptId}`;
      setShareUrl(url);
      setShowShareModal(true);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `history/${currentPromptId}`);
    }
  };

  const clearAllHistory = async () => {
    if (!user || history.length === 0) return;
    if (!confirm('Are you sure you want to permanently clear your entire optimization history?')) return;
    
    try {
      const deletePromises = history.map(item => deleteDoc(doc(db, 'history', item.id)));
      await Promise.all(deletePromises);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'history/batch');
    }
  };

  const deleteHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'history', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `history/${id}`);
    }
  };

  useEffect(() => {
    if (!user) {
      setAllFeedback([]);
      return;
    }

    const q = query(
      collection(db, 'feedback'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fb = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setAllFeedback(fb);
    }, (error) => {
      console.warn("Feedback fetch restricted or failed:", error.message);
    });

    return () => unsubscribe();
  }, [user]);

  const submitFeedback = async () => {
    if (!user || !feedbackComment.trim()) return;
    setIsSubmittingFeedback(true);
    try {
      await addDoc(collection(db, 'feedback'), {
        userId: user.uid,
        userEmail: user.email,
        recipientEmail: 'rustamali7037029@gmail.com',
        rating: feedbackRating,
        category: feedbackCategory,
        comment: feedbackComment,
        createdAt: serverTimestamp()
      });
      setFeedbackSubmitted(true);
      setFeedbackComment('');
      setFeedbackRating(0);
      setFeedbackCategory('General Feedback');
      setTimeout(() => setFeedbackSubmitted(false), 3000);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'feedback');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(optimizedOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const highlightTags = (text: string) => {
    return text.split(/(\[[^\]]+\])/g).map((part, i) => {
      if (part.startsWith('[') && part.endsWith(']')) {
        return <span key={i} className="text-indigo-400 font-bold bg-indigo-500/10 px-1 rounded">{part}</span>;
      }
      return part;
    });
  };

  if (isSharedView) {
    return (
      <div className="min-h-screen flex flex-col bg-brand-bg text-slate-300 font-sans overflow-hidden grid-bg">
        <nav className="h-20 flex items-center justify-between px-8 border-b border-white/5 bg-brand-surface/80 backdrop-blur-xl shrink-0 z-20">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-brand-accent/10 border border-brand-accent/20 rounded-xl flex items-center justify-center">
              <Zap className="w-6 h-6 text-brand-accent" />
            </div>
            <div>
              <h1 className="text-xl font-display font-bold text-white tracking-tight flex items-baseline gap-1">
                Prompt<span className="text-brand-accent">Optimizer</span>
                <span className="text-[10px] bg-emerald-500/10 text-emerald-500 px-1.5 py-0.5 rounded ml-2 font-mono uppercase tracking-widest font-bold">Public View</span>
              </h1>
              <p className="text-[9px] uppercase tracking-[0.2em] text-slate-500 font-bold mt-1">Workspace-Ready Logic Specification</p>
            </div>
          </div>
          <button 
            onClick={() => window.location.href = window.location.origin}
            className="px-6 py-2.5 bg-brand-accent text-white font-bold rounded-xl text-xs uppercase tracking-widest hover:bg-brand-accent/90 transition-all flex items-center gap-2"
          >
            Create Your Own <ArrowRight size={14} />
          </button>
        </nav>

        <main className="flex-1 flex overflow-hidden p-6 max-w-5xl mx-auto w-full">
          <section className="flex-1 flex flex-col architect-card border-none bg-brand-card/20 overflow-hidden shadow-2xl">
            {loadingShared ? (
              <div className="h-full flex items-center justify-center">
                <RefreshCw className="animate-spin text-brand-accent" size={32} />
              </div>
            ) : sharedPrompt ? (
              <>
                <div className="flex items-center justify-between p-6 border-b border-white/5 bg-brand-card/30">
                  <div className="flex items-center gap-4">
                    <div className="p-2.5 bg-brand-accent/10 rounded-xl text-brand-accent">
                      <Check size={20} />
                    </div>
                    <div>
                      <h2 className="text-[11px] font-black uppercase tracking-[0.4em] text-slate-400">Blueprint ID: {new URLSearchParams(window.location.search).get('shareId')?.slice(0, 8)}</h2>
                      <p className="text-[9px] text-slate-600 mt-1 uppercase font-bold tracking-widest">Optimized with {sharedPrompt.framework} framework</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(sharedPrompt.optimizedOutput);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex items-center gap-3 text-[10px] uppercase font-black tracking-widest px-6 py-3 bg-brand-accent/10 hover:bg-brand-accent/20 text-brand-accent rounded-xl border border-brand-accent/30 transition-all"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Captured' : 'Acquire Copy'}
                  </button>
                </div>
                <div className="flex-1 p-10 overflow-y-auto scrollbar-custom text-slate-200 leading-relaxed bg-grid-slate-900/[0.04] relative">
                  <div className="absolute inset-0 grid-bg pointer-events-none opacity-[0.03]"></div>
                  <div className="max-w-none whitespace-pre-wrap font-sans relative z-10">
                    {highlightTags(sharedPrompt.optimizedOutput)}
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-700 space-y-4">
                <X size={48} className="opacity-10" />
                <p className="text-sm font-medium tracking-wide uppercase">Specification Not Found or Expired</p>
                <button 
                  onClick={() => window.location.href = window.location.origin}
                  className="text-indigo-400 text-xs font-bold hover:underline"
                >
                  Back to Architect
                </button>
              </div>
            )}
          </section>
        </main>
        <footer className="h-16 flex items-center justify-center px-8 border-t border-white/5 bg-brand-surface text-[10px] text-slate-500 uppercase tracking-[0.2em] font-black">
          Produced via Prompt Optimizer by KWK Creatives
        </footer>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-bg">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
        >
          <RefreshCw className="w-8 h-8 text-indigo-500" />
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-bg p-6 grid-bg">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full architect-card p-10 text-center space-y-8"
        >
          <div className="relative inline-block">
            <div className="w-20 h-20 bg-brand-accent rounded-3xl flex items-center justify-center mx-auto shadow-[0_0_40px_-10px_rgba(99,102,241,0.5)] transform rotate-3">
              <Sparkles className="w-10 h-10 text-white -rotate-3" />
            </div>
            <motion.div 
              animate={{ opacity: [0.3, 0.6, 0.3] }}
              transition={{ duration: 4, repeat: Infinity }}
              className="absolute -inset-4 bg-brand-accent/20 blur-2xl rounded-full -z-10" 
            />
          </div>

          <div className="space-y-2">
            <h1 className="text-4xl font-display font-bold text-white tracking-tight">Prompt Optimizer</h1>
            <p className="text-slate-400 leading-relaxed font-medium">
              Transform your normal prompts into workspace-ready prompts through advanced logic specifications.
            </p>
          </div>

          <button 
            onClick={signInWithGoogle}
            className="w-full py-4 px-6 bg-brand-accent text-white font-bold rounded-2xl hover:bg-indigo-500 transition-all flex items-center justify-center gap-3 shadow-xl shadow-indigo-600/20 active:scale-[0.98]"
          >
            <User className="w-5 h-5" />
            Launch with Google
          </button>
          
          <div className="pt-8 border-t border-white/5">
            <p className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-500 mb-4">Optimization Credits</p>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs text-white/60">Lead:</span>
                <span className="text-xs font-bold text-white">Rustam Ali</span>
              </div>
              <div className="flex justify-center gap-6">
                <a href="https://kwkcreatives.com/" target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 hover:text-brand-accent transition-colors uppercase tracking-widest">
                  <Globe size={12} /> Studio
                </a>
                <a href="mailto:rustamali7037029@gmail.com" className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 hover:text-brand-accent transition-colors uppercase tracking-widest">
                  <Mail size={12} /> Direct
                </a>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-brand-bg text-slate-300 font-sans overflow-hidden grid-bg">
      <Joyride
        steps={tourSteps}
        run={runTour}
        continuous={true}
        onEvent={handleJoyrideCallback}
        options={{
          primaryColor: '#8b5cf6',
          textColor: '#0a0a0a',
          backgroundColor: '#ffffff',
          arrowColor: '#ffffff',
          zIndex: 1000,
          showProgress: true,
        }}
        styles={{
          tooltipContainer: {
            textAlign: 'left',
            borderRadius: '16px',
            padding: '8px',
          },
          buttonPrimary: {
            borderRadius: '8px',
            fontSize: '11px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            padding: '10px 20px',
          },
          buttonBack: {
            fontSize: '11px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            marginRight: '10px',
            color: '#64748b',
          },
          buttonSkip: {
            fontSize: '11px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            color: '#64748b',
          }
        }}
      />
      {/* Navigation */}
      <nav id="tour-nav" className="h-20 flex items-center justify-between px-8 border-b border-white/5 bg-brand-surface/80 backdrop-blur-xl shrink-0 z-20">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-brand-accent/10 border border-brand-accent/20 rounded-xl flex items-center justify-center">
            <Zap className="w-6 h-6 text-brand-accent" />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-white tracking-tight flex items-baseline gap-1">
              Prompt<span className="text-brand-accent">Optimizer</span>
              <span className="text-[10px] bg-brand-accent/10 text-brand-accent px-1.5 py-0.5 rounded ml-2 font-mono">v1.2</span>
            </h1>
            <p className="text-[9px] uppercase tracking-[0.2em] text-slate-500 font-bold mt-1">High-Fidelity Prompt Engineering</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 pl-6 border-l border-white/5">
            <button 
              onClick={() => setIsEditingProfile(true)}
              className="text-right hidden sm:block group hover:opacity-80 transition-opacity"
            >
              <p className="text-xs font-bold text-white leading-none">{userProfile?.displayName || user.displayName}</p>
              <p className="text-[9px] text-slate-500 uppercase tracking-widest mt-1.5">{userProfile?.role || 'Master Optimizer'}</p>
            </button>
            <div className="relative group">
              <img 
                src={userProfile?.photoURL || user.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${user.displayName}`} 
                className="w-10 h-10 rounded-2xl border border-white/5 shadow-lg bg-brand-card cursor-pointer group-hover:border-brand-accent/50 transition-all" 
                alt="User"
                onClick={() => setIsEditingProfile(true)}
              />
              <div className="absolute -top-1 -right-1 w-3 h-3 bg-brand-accent rounded-full border-2 border-brand-bg shadow-sm opacity-0 group-hover:opacity-100 transition-opacity"></div>
            </div>
            <button 
              onClick={() => auth.signOut()}
              className="p-2 text-slate-500 hover:text-red-400 transition-colors"
              title="Terminate Session"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden p-4 lg:p-6 gap-6">
        {/* Tab Switcher (Mobile Only) */}
        <div className="flex lg:hidden bg-brand-card/40 p-1 rounded-2xl border border-white/5 mb-2">
          <button 
            onClick={() => setActiveTab('input')}
            className={cn(
              "flex-1 py-3 text-[10px] uppercase font-black tracking-widest rounded-xl transition-all",
              activeTab === 'input' ? "bg-brand-accent text-white shadow-lg shadow-brand-accent/20" : "text-slate-500"
            )}
          >
            Drafting
          </button>
          <button 
            onClick={() => setActiveTab('output')}
            className={cn(
              "flex-1 py-3 text-[10px] uppercase font-black tracking-widest rounded-xl transition-all",
              activeTab === 'output' ? "bg-brand-accent text-white shadow-lg shadow-brand-accent/20" : "text-slate-500"
            )}
          >
            Optimization
          </button>
        </div>

        {/* Left Side: Input Panel */}
        <section className={cn(
          "w-full lg:w-[42%] flex flex-col gap-6 overflow-y-auto pr-1 scrollbar-custom",
          activeTab === 'output' ? "hidden lg:flex" : "flex"
        )}>
          <div className="flex-1 flex flex-col architect-card p-6 lg:p-8 min-h-[460px]">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-brand-accent"></div>
                <h2 className="text-[11px] font-bold uppercase tracking-[0.3em] text-slate-500">Drafting Slate</h2>
                
                <div className="flex items-center gap-1 ml-4 border-l border-white/5 pl-4">
                  <button 
                    id="tour-templates"
                    onClick={() => setShowTemplates(!showTemplates)}
                    className={cn(
                      "p-1.5 transition-all rounded-lg flex items-center gap-2",
                      showTemplates ? "bg-brand-accent/20 text-brand-accent" : "text-slate-600 hover:text-slate-400"
                    )}
                    title="Template Library"
                  >
                    <LayoutTemplate size={14} />
                    <span className="text-[9px] font-black uppercase tracking-widest hidden sm:inline">Templates</span>
                  </button>

                  <button 
                    onClick={handleClear}
                    className="p-1.5 text-slate-600 hover:text-red-400 transition-colors"
                    title="Clear Blueprint"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <button 
                onClick={toggleListening}
                className={cn(
                  "p-2.5 rounded-xl transition-all border",
                  isListening 
                    ? "bg-red-500/10 text-red-500 border-red-500/20 animate-pulse" 
                    : "bg-white/[0.02] border-white/5 hover:bg-slate-800 text-slate-400"
                )}
              >
                {isListening ? <Mic size={20} /> : <MicOff size={20} />}
              </button>
            </div>
            
            <div id="tour-input" className="flex-1 flex flex-col relative">
              <textarea 
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                className="flex-1 bg-transparent border-none text-slate-200 resize-none focus:ring-0 text-lg lg:text-xl placeholder:text-slate-700 block font-sans font-medium scrollbar-custom"
                placeholder="Describe your intent in plain language... The Optimizer will handle the technical scaffolding."
              />
              <div className={cn(
                "absolute bottom-0 right-0 text-[9px] font-mono font-black uppercase tracking-widest px-2 py-1 rounded bg-black/40 backdrop-blur-sm border border-white/5 flex items-center gap-3",
                rawInput.length > 5000 ? "text-red-400 border-red-500/20" : "text-slate-500"
              )}>
                <button 
                  id="tour-analyze"
                  onClick={handleSuggest}
                  disabled={isSuggesting || !rawInput.trim()}
                  className="flex items-center gap-1.5 hover:text-brand-accent transition-colors disabled:opacity-50"
                >
                  {isSuggesting ? <RefreshCw size={10} className="animate-spin" /> : <Sparkles size={10} />}
                  <span>Analyze Draft</span>
                </button>
                <span className="w-[1px] h-2.5 bg-white/10"></span>
                <span>{rawInput.length.toLocaleString()} / 5,000</span>
              </div>
            </div>

            {/* Suggestions Display */}
            {suggestions.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-6 p-4 rounded-2xl bg-brand-accent/5 border border-brand-accent/10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap size={12} className="text-brand-accent" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-brand-accent">Pattern Optimizations</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => {
                        const combined = suggestions.map(s => `[Improvement: ${s}]`).join('\n\n');
                        setRawInput(prev => `${prev.trim()}\n\n${combined}`);
                        setSuggestions([]);
                      }}
                      className="text-[9px] font-black uppercase tracking-widest text-brand-accent bg-brand-accent/10 px-2.5 py-1 rounded-lg border border-brand-accent/20 hover:bg-brand-accent/20 transition-all"
                    >
                      Apply All
                    </button>
                    <button onClick={() => setSuggestions([])} className="text-slate-600 hover:text-slate-400">
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  {suggestions.map((suggestion, idx) => (
                    <motion.button
                      key={idx}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      onClick={() => setRawInput(prev => `${prev.trim()}\n\n[Improvement: ${suggestion}]`)}
                      className="w-full text-left p-2.5 rounded-xl bg-white/[0.02] border border-white/5 hover:border-brand-accent/20 hover:bg-brand-accent/[0.02] text-[11px] text-slate-400 hover:text-slate-200 transition-all group flex items-start gap-3"
                    >
                      <span className="flex-shrink-0 w-5 h-5 rounded-lg bg-white/5 flex items-center justify-center text-[9px] font-black text-slate-600 group-hover:bg-brand-accent/10 group-hover:text-brand-accent transition-colors">
                        0{idx + 1}
                      </span>
                      <span className="leading-relaxed">{suggestion}</span>
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            )}

            <AnimatePresence>
              {showTemplates && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  className="absolute inset-x-8 top-24 bottom-32 bg-brand-card/95 backdrop-blur-xl border border-white/10 rounded-2xl z-30 flex flex-col overflow-hidden shadow-2xl shadow-black/50"
                >
                  <div className="p-6 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Template Foundry</h3>
                      <p className="text-[9px] text-slate-500 mt-1 uppercase font-bold tracking-widest">Select a pre-engineered starting point</p>
                    </div>
                    <button onClick={() => setShowTemplates(false)} className="p-2 hover:bg-white/5 rounded-full">
                      <X size={18} />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-custom">
                    {Array.from(new Set(PROMPT_TEMPLATES.map(t => t.category))).map(category => (
                      <div key={category} className="space-y-3">
                        <h4 className="text-[10px] font-black text-brand-accent uppercase tracking-widest pl-2">{category}</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {PROMPT_TEMPLATES.filter(t => t.category === category).map(template => (
                            <button
                              key={template.id}
                              onClick={() => applyTemplate(template)}
                              className="p-4 text-left bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 hover:border-brand-accent/30 rounded-xl transition-all group"
                            >
                              <div className="flex items-center gap-3 mb-2">
                                <span className="text-xl">{template.icon}</span>
                                <span className="text-xs font-bold text-slate-200 group-hover:text-brand-accent transition-colors">{template.title}</span>
                              </div>
                              <p className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">{template.content}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            
            <div id="tour-frameworks" className="pt-8 mt-8 border-t border-white/5 grid grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <label className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Logic Framework</label>
                <select 
                  value={options.framework}
                  onChange={(e) => setOptions({ ...options, framework: e.target.value })}
                  className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs text-slate-300 outline-none focus:border-brand-accent/50 transition-colors appearance-none cursor-pointer"
                >
                  <option>TREI Framework</option>
                  <option>Chain of Thought</option>
                  <option>Few-Shot Logic</option>
                </select>
              </div>
              <div className="space-y-2.5">
                <label className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Acoustic Tone</label>
                <select 
                   value={options.tone}
                   onChange={(e) => setOptions({ ...options, tone: e.target.value })}
                   className="w-full bg-white/[0.03] border border-white/10 rounded-xl py-3 px-4 text-xs text-slate-300 outline-none focus:border-brand-accent/50 transition-colors appearance-none cursor-pointer"
                >
                  <option>Professional</option>
                  <option>Engineering</option>
                  <option>Creative</option>
                  <option>Academic</option>
                </select>
              </div>
            </div>
          </div>

          {/* History Section */}
          <div id="tour-history" className="architect-card flex flex-col overflow-hidden bg-brand-card/60">
            <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/[0.01]">
              <button 
                onClick={() => setShowHistory(!showHistory)}
                className="flex items-center gap-3 hover:text-brand-accent transition-colors text-left"
              >
                <History size={16} className="text-brand-accent" />
                <span className="text-[11px] text-slate-500 uppercase font-bold tracking-[0.3em]">History Archive</span>
                <div className="flex items-center gap-1.5 ml-2">
                  <span className="text-[10px] font-mono font-bold text-brand-accent bg-brand-accent/10 px-2 py-0.5 rounded-full border border-brand-accent/20">
                    {filteredHistory.length}
                    {filteredHistory.length !== history.length && ` / ${history.length}`}
                  </span>
                </div>
              </button>
              
              {history.length > 0 && showHistory && (
                <button 
                  onClick={clearAllHistory}
                  className="text-[9px] uppercase font-black tracking-widest text-slate-600 hover:text-red-400 transition-colors flex items-center gap-1.5"
                >
                  <Trash2 size={12} />
                  Clear All
                </button>
              )}
            </div>
            
            <AnimatePresence>
              {showHistory && (
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: 'auto' }}
                  exit={{ height: 0 }}
                  className="overflow-hidden border-t border-white/5"
                >
                    <div className="px-4 py-4 bg-white/[0.02] border-b border-white/5 space-y-4">
                      {/* Search Bar */}
                      <div className="relative">
                        <input 
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search archive by keyword..."
                          className="w-full bg-brand-bg/50 border border-white/5 rounded-xl py-2.5 pl-9 pr-4 text-[10px] text-slate-300 outline-none focus:border-brand-accent/30 transition-all font-medium"
                        />
                        <LayoutTemplate size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
                        {searchQuery && (
                          <button 
                            onClick={() => setSearchQuery('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-white transition-colors"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 items-center justify-between">
                        <div className="flex flex-wrap gap-2">
                          <select 
                            value={filterTone}
                            onChange={(e) => setFilterTone(e.target.value)}
                            className="bg-brand-surface/50 border border-white/5 rounded-lg px-2 py-1.5 text-[9px] uppercase font-bold tracking-widest text-slate-500 outline-none focus:border-brand-accent/30 cursor-pointer"
                          >
                            <option>All Tones</option>
                            <option>Professional</option>
                            <option>Engineering</option>
                            <option>Creative</option>
                            <option>Academic</option>
                          </select>
                          
                          <select 
                            value={filterFramework}
                            onChange={(e) => setFilterFramework(e.target.value)}
                            className="bg-brand-surface/50 border border-white/5 rounded-lg px-2 py-1.5 text-[9px] uppercase font-bold tracking-widest text-slate-500 outline-none focus:border-brand-accent/30 cursor-pointer"
                          >
                            <option>All Frameworks</option>
                            <option>TREI Framework</option>
                            <option>Chain of Thought</option>
                            <option>Few-Shot Logic</option>
                          </select>

                          {(filterTone !== 'All Tones' || filterFramework !== 'All Frameworks' || searchQuery) && (
                            <button 
                              onClick={() => {
                                setFilterTone('All Tones');
                                setFilterFramework('All Frameworks');
                                setSearchQuery('');
                              }}
                              className="text-[9px] text-brand-accent hover:underline uppercase font-black tracking-widest px-2"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        <button 
                          onClick={() => setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest')}
                          className="flex items-center gap-2 bg-brand-accent/5 border border-brand-accent/10 rounded-lg px-3 py-1.5 text-[9px] uppercase font-black tracking-widest text-brand-accent hover:bg-brand-accent/10 transition-colors"
                        >
                          <Clock size={10} />
                          {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
                        </button>
                      </div>
                    </div>

                    <div className="p-3 space-y-2 max-h-96 scrollbar-custom overflow-y-auto">
                      {filteredHistory.length > 0 ? (() => {
                        // Group by threadId to only show unique threads in main list
                        const threadMap = new Map<string, any[]>();
                        filteredHistory.forEach(item => {
                          const tid = item.threadId || item.id;
                          if (!threadMap.has(tid)) threadMap.set(tid, []);
                          threadMap.get(tid)!.push(item);
                        });

                        return Array.from(threadMap.entries()).map(([threadId, items], tIdx) => {
                          const latest = items[0]; // because filteredHistory is sorted by date
                          const hasVersions = items.length > 1;
                          const isExpanded = expandedThreadId === threadId;

                          return (
                            <div key={threadId} className="space-y-1">
                              <motion.div 
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: tIdx * 0.05 }}
                                className={cn(
                                  "w-full text-left group relative bg-white/[0.01] rounded-2xl border transition-all",
                                  currentPromptId === latest.id ? "border-brand-accent/30 bg-brand-accent/[0.03]" : "border-transparent hover:bg-white/5 hover:border-white/5"
                                )}
                              >
                                <div 
                                  onClick={() => {
                                    setRawInput(latest.rawInput);
                                    setOptimizedOutput(latest.optimizedOutput);
                                    setOptions({ tone: latest.tone, framework: latest.framework });
                                    setCurrentPromptId(latest.id);
                                    setActiveThreadId(latest.threadId);
                                    setActiveTab('output');
                                  }}
                                  className="w-full p-4 cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 mb-1">
                                    <p className="text-xs text-slate-200 font-bold line-clamp-1 pr-14 leading-relaxed font-sans">{latest.rawInput}</p>
                                    {hasVersions && (
                                      <span className="text-[8px] bg-brand-accent/20 text-brand-accent px-1.5 py-0.5 rounded-md font-black uppercase tracking-widest flex-shrink-0">
                                        V{latest.version || 1}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <span className="text-[9px] uppercase font-black tracking-widest text-brand-accent/60">{latest.framework}</span>
                                    <span className="w-1 h-1 rounded-full bg-slate-800"></span>
                                    <span className="text-[9px] text-slate-500 font-mono">{new Date(latest.createdAt?.seconds * 1000).toLocaleDateString()}</span>
                                  </div>
                                </div>

                                <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                  {hasVersions && (
                                    <button 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedThreadId(isExpanded ? null : threadId);
                                      }}
                                      className={cn(
                                        "p-2 rounded-lg transition-colors",
                                        isExpanded ? "bg-brand-accent/20 text-brand-accent" : "text-slate-500 hover:text-white"
                                      )}
                                      title="View Version History"
                                    >
                                      <History size={14} />
                                    </button>
                                  )}
                                  <button 
                                    onClick={(e) => deleteHistoryItem(latest.id, e)}
                                    className="p-2 text-slate-500 hover:text-red-400 transition-all hover:bg-red-400/10 rounded-lg"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </motion.div>

                              {/* Versions Sub-list */}
                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div 
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden ml-4 pl-4 border-l border-white/5 space-y-1"
                                  >
                                    {items.slice(1).map((vItem, vIdx) => (
                                      <div key={vItem.id} className="relative group/version">
                                        <button 
                                          onClick={() => {
                                            setRawInput(vItem.rawInput);
                                            setOptimizedOutput(vItem.optimizedOutput);
                                            setOptions({ tone: vItem.tone, framework: vItem.framework });
                                            setCurrentPromptId(vItem.id);
                                            setActiveThreadId(vItem.threadId);
                                            setActiveTab('output');
                                          }}
                                          className={cn(
                                            "w-full p-2.5 text-left text-[11px] rounded-xl transition-all flex items-center justify-between",
                                            currentPromptId === vItem.id ? "bg-brand-accent/10 text-brand-accent" : "text-slate-500 hover:bg-white/5 hover:text-slate-300"
                                          )}
                                        >
                                          <div className="flex items-center gap-3 overflow-hidden">
                                            <span className="text-[8px] font-black opacity-40">V{vItem.version}</span>
                                            <span className="truncate">{new Date(vItem.createdAt?.seconds * 1000).toLocaleString()}</span>
                                          </div>
                                          <div className="flex items-center gap-2 opacity-0 group-hover/version:opacity-100 transition-opacity">
                                            <RefreshCw size={10} className="text-brand-accent" />
                                            <span className="text-[8px] font-black uppercase tracking-widest">Revert</span>
                                          </div>
                                        </button>
                                        <button 
                                          onClick={(e) => deleteHistoryItem(vItem.id, e)}
                                          className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover/version:opacity-100 p-1 text-slate-600 hover:text-red-400"
                                        >
                                          <Trash2 size={10} />
                                        </button>
                                      </div>
                                    ))}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        });
                      })() : (
                      <div className="text-[10px] text-center py-8 text-slate-600 font-bold uppercase tracking-widest opacity-40">
                        <History size={24} className="mx-auto mb-3" />
                        No Archives Found
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button 
            id="tour-optimize"
            onClick={handleOptimize}
            disabled={isOptimizing || !rawInput.trim()}
            className="w-full bg-brand-accent hover:bg-brand-accent/90 disabled:opacity-40 disabled:bg-slate-800 text-white font-black py-5 rounded-2xl shadow-2xl shadow-brand-accent/20 transition-all flex items-center justify-center gap-3 group transform active:scale-[0.98] mt-4"
          >
            {isOptimizing ? (
              <RefreshCw className="animate-spin" size={24} />
            ) : (
              <>
                <span className="text-lg tracking-tight">Upgrade to Workspace-Ready Prompt</span>
                <ArrowRight className="w-6 h-6 group-hover:translate-x-1.5 transition-transform" />
              </>
            )}
          </button>
        </section>

        {/* Right Side: Output Panel */}
        <section id="tour-optimization" className={cn(
          "flex-1 flex flex-col architect-card border-none bg-brand-card/20 overflow-hidden",
          activeTab === 'input' ? "hidden lg:flex" : "flex"
        )}>
          {/* Output Panel Header Tabs */}
          <div className="flex bg-white/[0.02] border-b border-white/5">
            <button 
              onClick={() => setOutputTab('optimization')}
              className={cn(
                "flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] transition-all relative overflow-hidden",
                outputTab === 'optimization' ? "text-brand-accent bg-brand-accent/5" : "text-slate-500 hover:text-slate-300"
              )}
            >
              <div className="flex items-center justify-center gap-2">
                <Zap size={14} />
                Optimization
              </div>
              {outputTab === 'optimization' && (
                <motion.div layoutId="output-active-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-accent" />
              )}
            </button>
            <button 
              onClick={() => setOutputTab('feedback')}
              className={cn(
                "flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] transition-all relative overflow-hidden",
                outputTab === 'feedback' ? "text-brand-accent bg-brand-accent/5" : "text-slate-500 hover:text-slate-300"
              )}
            >
              <div className="flex items-center justify-center gap-2">
                <MessageCircle size={14} />
                Feedback
              </div>
              {outputTab === 'feedback' && (
                <motion.div layoutId="output-active-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-accent" />
              )}
            </button>
          </div>

          <AnimatePresence mode="wait">
            {outputTab === 'optimization' ? (
              <motion.div 
                key="spec"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="flex-1 flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between p-6 border-b border-white/5 bg-brand-card/30">
                  <div className="flex items-center gap-4">
                    <div className="p-2.5 bg-brand-accent/10 rounded-xl text-brand-accent border border-brand-accent/20">
                      <Zap size={20} />
                    </div>
                    <div>
                      <h2 className="text-[11px] font-black uppercase tracking-[0.4em] text-slate-400">Final Optimization</h2>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-[9px] text-slate-600 uppercase font-bold tracking-widest">Optimized Output Stream</p>
                        <span className="w-1 h-1 rounded-full bg-slate-800"></span>
                        <p className={cn(
                          "text-[9px] font-mono font-bold tracking-widest",
                          optimizedOutput.length > 10000 ? "text-red-400" : "text-slate-500"
                        )}>
                          {optimizedOutput.length.toLocaleString()} / 10,000
                        </p>
                      </div>
                    </div>
                  </div>
                  <button 
                    onClick={copyToClipboard}
                    disabled={!optimizedOutput}
                    className="flex items-center gap-3 text-[10px] uppercase font-black tracking-widest px-6 py-3 bg-brand-accent/10 hover:bg-brand-accent/20 text-brand-accent rounded-xl border border-brand-accent/30 transition-all disabled:opacity-20 active:scale-95 shadow-inner"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Captured' : 'Acquire Copy'}
                  </button>
                  {user && currentPromptId && (
                    <button 
                      onClick={handleShare}
                      className="flex items-center gap-3 text-[10px] uppercase font-black tracking-widest px-6 py-3 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl border border-white/10 transition-all active:scale-95 shadow-inner ml-2"
                    >
                      <Share2 size={14} />
                      Share
                    </button>
                  )}
                </div>
                
                <div className="flex-1 p-10 space-y-10 overflow-y-auto scrollbar-custom text-slate-200 leading-relaxed font-sans bg-grid-slate-900/[0.04] relative">
                  <div className="absolute inset-0 grid-bg pointer-events-none opacity-[0.03]"></div>
                  {optimizedOutput ? (
                    <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="max-w-none whitespace-pre-wrap font-sans relative z-10"
                    >
                      {highlightTags(optimizedOutput)}
                    </motion.div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-slate-800 space-y-6 relative z-10">
                      <div className="relative">
                        <Sparkles size={64} className="opacity-[0.02]" />
                        <motion.div 
                          animate={{ scale: [1, 1.1, 1], opacity: [0.3, 0.5, 0.3] }}
                          transition={{ duration: 5, repeat: Infinity }}
                          className="absolute inset-0 bg-brand-accent/10 blur-3xl -z-10"
                        />
                      </div>
                      <p className="text-[11px] font-black tracking-[0.5em] uppercase opacity-40">Ready for optimization sequence</p>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="feedback"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="flex-1 flex flex-col p-6 lg:p-10 bg-grid-slate-900/[0.02] overflow-y-auto scrollbar-custom"
              >
                <div className="max-w-xl mx-auto w-full space-y-12">
                  <div className="flex bg-white/5 p-1 rounded-2xl w-fit mx-auto mb-8">
                    <button 
                      onClick={() => setFeedbackView('form')}
                      className={cn(
                        "px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                        feedbackView === 'form' ? "bg-brand-accent text-white shadow-lg" : "text-slate-500 hover:text-slate-300"
                      )}
                    >
                      Send Feedback
                    </button>
                    <button 
                      onClick={() => setFeedbackView('list')}
                      className={cn(
                        "px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                        feedbackView === 'list' ? "bg-brand-accent text-white shadow-lg" : "text-slate-500 hover:text-slate-300"
                      )}
                    >
                      Community Insights
                    </button>
                  </div>

                  <AnimatePresence mode="wait">
                    {feedbackView === 'form' ? (
                      <motion.div 
                        key="fb-form"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="space-y-12"
                      >
                        <div className="space-y-4 text-center">
                          <div className="inline-flex items-center justify-center p-3 bg-brand-accent/10 rounded-2xl text-brand-accent mb-4">
                            <MessageCircle size={32} />
                          </div>
                          <h2 className="text-3xl font-black text-white tracking-tight">Evolving the Architect</h2>
                          <p className="text-slate-500 text-[11px] uppercase font-bold tracking-[0.3em] leading-relaxed">Your data signals directly influence our neural optimization mappings</p>
                        </div>

                        <div className="space-y-10">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-6">
                              <label className="text-[10px] text-slate-500 uppercase font-black tracking-[0.3em] flex items-center gap-2">
                                <Zap size={12} className="text-brand-accent" />
                                Performance Fidelity
                              </label>
                              <div className="grid grid-cols-5 gap-2">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button 
                                    key={star}
                                    onClick={() => setFeedbackRating(star)}
                                    className={cn(
                                      "aspect-square rounded-2xl border flex flex-col items-center justify-center gap-2 transition-all group relative overflow-hidden",
                                      feedbackRating >= star 
                                        ? "bg-brand-accent/10 border-brand-accent text-brand-accent shadow-[0_0_20px_rgba(139,92,246,0.1)]" 
                                        : "bg-white/[0.01] border-white/5 text-slate-700 hover:border-white/10"
                                    )}
                                  >
                                    <Zap size={16} className={cn("transition-transform group-hover:scale-110", feedbackRating >= star ? "fill-current" : "")} />
                                    <span className="text-[8px] font-black tracking-widest">{star}</span>
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-6">
                              <label className="text-[10px] text-slate-500 uppercase font-black tracking-[0.3em] flex items-center gap-2 text-right justify-end">
                                <LayoutTemplate size={12} className="text-brand-accent" />
                                Classification
                              </label>
                              <div className="relative group">
                                <select 
                                  value={feedbackCategory}
                                  onChange={(e) => setFeedbackCategory(e.target.value)}
                                  className="w-full bg-black/20 border border-white/5 rounded-2xl px-6 py-4.5 text-xs font-bold text-slate-300 outline-none focus:border-brand-accent/30 transition-all appearance-none cursor-pointer shadow-inner pr-12"
                                >
                                  <option>Bug Report</option>
                                  <option>Feature Request</option>
                                  <option>General Feedback</option>
                                  <option>Other</option>
                                </select>
                                <Plus size={14} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-600 pointer-events-none group-hover:text-brand-accent transition-colors" />
                              </div>
                            </div>
                          </div>

                          <div className="space-y-6">
                            <label className="text-[10px] text-slate-500 uppercase font-black tracking-[0.3em] flex items-center gap-2">
                              <LayoutTemplate size={12} className="text-brand-accent" />
                              Observations Archive
                            </label>
                            <div className="relative">
                              <textarea 
                                value={feedbackComment}
                                onChange={(e) => setFeedbackComment(e.target.value)}
                                placeholder="Log your structural feedback here... What features should we architect next?"
                                className="w-full bg-black/20 border border-white/5 rounded-3xl p-8 text-sm text-slate-300 outline-none focus:border-brand-accent/30 transition-all h-56 resize-none font-medium leading-relaxed shadow-inner"
                              />
                              <div className="absolute bottom-6 right-8 text-[9px] font-mono font-bold text-slate-700">
                                {feedbackComment.length} / 2,000
                              </div>
                            </div>
                          </div>

                          <button 
                            onClick={submitFeedback}
                            disabled={isSubmittingFeedback || !feedbackComment.trim()}
                            className="w-full bg-brand-accent hover:bg-brand-accent/90 disabled:opacity-20 disabled:grayscale text-white font-black py-6 rounded-2xl shadow-2xl shadow-brand-accent/30 transition-all flex items-center justify-center gap-4 group transform active:scale-[0.98] relative overflow-hidden"
                          >
                            <div className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/5 to-white/0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
                            
                            {isSubmittingFeedback ? (
                              <RefreshCw className="animate-spin" size={24} />
                            ) : feedbackSubmitted ? (
                              <>
                                <Check size={24} className="animate-bounce" />
                                <span className="text-base uppercase tracking-widest font-black">Transmission Locked</span>
                              </>
                            ) : (
                              <>
                                <span className="text-base uppercase tracking-widest font-black">Decrypt & Transmit Data</span>
                                <Send size={20} className="group-hover:translate-x-2 group-hover:-translate-y-2 transition-transform" />
                              </>
                            )}
                          </button>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div 
                        key="fb-list"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="space-y-6"
                      >
                        <div className="text-center mb-8">
                          <h2 className="text-xl font-display font-bold text-white mb-2">Live Feedback Stream</h2>
                          <p className="text-[9px] text-slate-500 uppercase tracking-widest font-black">Global optimization signals from the community</p>
                        </div>

                        {allFeedback.length > 0 ? (
                          <div className="space-y-4">
                            {allFeedback.map((fb, idx) => (
                              <motion.div 
                                key={fb.id}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: idx * 0.05 }}
                                className="p-6 rounded-3xl bg-white/[0.02] border border-white/5 space-y-4 relative overflow-hidden group"
                              >
                                <div className="flex items-start justify-between">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-xl bg-brand-accent/10 flex items-center justify-center text-brand-accent border border-brand-accent/20">
                                      <Zap size={14} className="fill-current" />
                                    </div>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[8px] bg-brand-accent/20 text-brand-accent px-1.5 py-0.5 rounded-md font-black uppercase tracking-widest">
                                          {fb.category || 'Feedback'}
                                        </span>
                                        <div className="flex gap-0.5">
                                          {[...Array(5)].map((_, i) => (
                                            <Zap key={i} size={8} className={cn(i < fb.rating ? "text-brand-accent fill-current" : "text-slate-800")} />
                                          ))}
                                        </div>
                                        <span className="text-[8px] font-mono text-slate-600">
                                          {new Date(fb.createdAt?.seconds * 1000).toLocaleDateString()}
                                        </span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 font-bold mt-0.5 truncate max-w-[200px]">
                                        User: {fb.userEmail?.split('@')[0]}...
                                      </p>
                                    </div>
                                  </div>
                                </div>
                                <p className="text-xs text-slate-300 leading-relaxed font-sans italic">"{fb.comment}"</p>
                              </motion.div>
                            ))}
                          </div>
                        ) : (
                          <div className="py-20 text-center">
                            <MessageSquare size={48} className="mx-auto text-slate-800 mb-4 opacity-20" />
                            <p className="text-[10px] uppercase font-black tracking-widest text-slate-600">No signals recorded yet</p>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* Share Modal */}
      <AnimatePresence>
        {showShareModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="architect-card max-w-lg w-full p-8 space-y-6"
            >
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-display font-bold text-white">Share Optimization</h3>
                <button 
                  onClick={() => setShowShareModal(false)}
                  className="p-2 hover:bg-white/5 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              
              <div className="space-y-4">
                <p className="text-sm text-slate-400">Anyone with this link can view this optimized prompt blueprint.</p>
                <div className="flex gap-2">
                  <input 
                    readOnly
                    value={shareUrl || ''}
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs font-mono text-indigo-400 outline-none"
                  />
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(shareUrl || '');
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="px-4 py-3 bg-brand-accent text-white rounded-xl hover:bg-indigo-500 transition-colors"
                  >
                    {copied ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                </div>
              </div>
              
              <button 
                onClick={() => window.open(shareUrl || '', '_blank')}
                className="w-full py-3 bg-white/5 border border-white/10 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
              >
                <ExternalLink size={16} /> Preview Link
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={downloadAsTxt}
                  className="py-3 bg-white/5 border border-white/10 rounded-xl font-bold text-[10px] uppercase tracking-widest hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                >
                  <Download size={14} /> Add to Notepad
                </button>
                <button 
                  onClick={shareToWhatsApp}
                  className="py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl font-bold text-[10px] uppercase tracking-widest hover:bg-emerald-500/20 text-emerald-400 transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle size={14} /> WhatsApp
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Edit Modal */}
      <AnimatePresence>
        {isEditingProfile && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsEditingProfile(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-brand-card rounded-3xl border border-white/10 shadow-2xl overflow-hidden shadow-black/50"
            >
              <div className="p-8 border-b border-white/5 bg-white/[0.02]">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">Identity Architect</h3>
                  <button onClick={() => setIsEditingProfile(false)} className="p-2 hover:bg-white/5 rounded-full transition-colors text-slate-500 hover:text-white">
                    <X size={20} />
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 uppercase font-bold tracking-widest leading-relaxed">Customize your presence in the optimization workspace</p>
              </div>

              <div className="p-8 space-y-8">
                <div className="flex justify-center">
                  <div className="relative group">
                    <img 
                      src={userProfile?.photoURL || user.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${user.displayName}`} 
                      className="w-24 h-24 rounded-[32px] border-2 border-brand-accent/20 shadow-2xl bg-brand-bg p-1" 
                      alt="Profile large"
                    />
                    <div className="absolute inset-0 bg-black/40 rounded-[32px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <p className="text-[8px] font-black uppercase tracking-widest text-white">Avatar Linked</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2.5">
                    <label className="text-[10px] text-slate-500 uppercase font-black tracking-widest ml-1">Display Name</label>
                    <input 
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full bg-white/[0.03] border border-white/5 rounded-2xl py-4 px-5 text-sm text-white outline-none focus:border-brand-accent/50 transition-all font-medium"
                      placeholder="Enter identity label..."
                    />
                  </div>

                  <div className="space-y-2.5">
                    <label className="text-[10px] text-slate-500 uppercase font-black tracking-widest ml-1">Strategic Designation</label>
                    <input 
                       type="text"
                       value={editRole}
                       onChange={(e) => setEditRole(e.target.value)}
                       className="w-full bg-white/[0.03] border border-white/5 rounded-2xl py-4 px-5 text-sm text-white outline-none focus:border-brand-accent/50 transition-all font-medium"
                       placeholder="Enter role (e.g. Master Optimizer)..."
                    />
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    onClick={() => setIsEditingProfile(false)}
                    className="flex-1 py-4 px-6 border border-white/5 hover:bg-white/5 rounded-2xl text-[10px] font-black uppercase tracking-widest text-slate-500 transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleUpdateProfile}
                    className="flex-1 py-4 px-6 bg-brand-accent hover:bg-brand-accent/90 rounded-2xl text-[10px] font-black uppercase tracking-widest text-white transition-all shadow-xl shadow-brand-accent/20"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer Navigation */}
      <footer className="min-h-16 py-6 flex flex-col items-center justify-between px-8 border-t border-white/5 bg-brand-surface shrink-0 text-[10px] text-slate-500 uppercase tracking-[0.2em] font-black z-20">
        <div className="w-full flex flex-col md:flex-row items-center justify-between mb-6 gap-6">
          <div className="flex gap-8">
            <p className="flex items-center gap-2">Optimizer Lead: <span className="text-white">Rustam Ali</span></p>
            <div className="w-1 h-1 rounded-full bg-slate-800 self-center hidden sm:block"></div>
            <p className="flex items-center gap-2">Studio: <span className="text-brand-accent">KWK Creatives</span></p>
          </div>
          <div className="flex items-center gap-6">
            <a href="mailto:rustamali7037029@gmail.com" className="hover:text-brand-accent transition-colors lowercase font-sans text-xs font-medium tracking-tight">rustamali7037029@gmail.com</a>
            <span className="text-slate-800 hidden sm:inline text-base font-thin">/</span>
            <a href="https://kwkcreatives.com/" target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-brand-accent transition-all hover:-translate-y-0.5">
              <Globe size={14} /> KWKCREATIVES.COM
            </a>
          </div>
        </div>
        <div className="w-full pt-6 border-t border-white/5 flex flex-col md:flex-row items-center justify-between text-slate-600 gap-4">
          <p>© 2026 PROMPT OPTIMIZER. ALL RIGHTS RESERVED.</p>
          <p className="flex items-center gap-2">DESIGNED & ENGINEERED IN THE CLOUD</p>
        </div>
      </footer>
    </div>
  );
}

