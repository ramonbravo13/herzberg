import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Clock, ShieldCheck, Save, RotateCcw, History, ArrowRight } from 'lucide-react';
import { dbService } from '../../services/db';
import Chat from '../../components/Chat';
import ClinicalNameForm from '../../components/ClinicalNameForm';
import { evaluateGuia1 } from '../../utils/nom035_metrics';
import { getDraft, clearDraft } from '../../utils/draftStorage';

export default function EvaluationPortal() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [organization, setOrganization] = useState(null);
  const [error, setError] = useState(null);
  const [started, setStarted] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [clinicalPendingResults, setClinicalPendingResults] = useState(null);
  const [draft, setDraft] = useState(null);
  const [initialChatMessages, setInitialChatMessages] = useState(null);
  
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const rawZone = queryParams.get('zone');
  
  let zone = null;
  if (rawZone) {
    try {
      zone = decodeURIComponent(atob(rawZone));
    } catch(e) {
      zone = rawZone; // Fallback in case there are old links with plaintext
    }
  }

  useEffect(() => {
    const initSessionAndFetchOrg = async () => {
      try {
        // 1. Check for saved draft for this token
        const savedDraft = getDraft(token);
        if (savedDraft) {
          setDraft(savedDraft);
        }

        // 2. Initialize HTTPOnly Session Cookie (Zero Trust)
        await fetch('/api/init-session', { method: 'POST' });

        // 3. Fetch Organization Details
        const org = await dbService.getOrganizationByToken(token);
        if (org) {
          if (org.subscriptionEndDate && new Date(org.subscriptionEndDate) < new Date()) {
            navigate('/expired', { replace: true });
          } else {
            const period = org.currentPeriod || 1;
            // The backend now reads the cookie automatically, no participantId needed
            const isCompleted = await dbService.checkParticipantCompletion(org.id, period);
            if (isCompleted) {
              clearDraft(token);
              setDraft(null);
              setAlreadyCompleted(true);
            } else {
              setOrganization(org);
            }
          }
        } else {
          setError('Enlace de evaluación inválido o expirado.');
        }
      } catch (err) {
        console.error(err);
        setError('Error al cargar la evaluación.');
      }
    };
    if (token) {
      initSessionAndFetchOrg();
    }
  }, [token, navigate]);

  // Resolve zone alias if applicable (in case an employee answered using a link before the microsite was renamed)
  let effectiveZone = zone;
  if (zone && organization?.periods) {
    const period = organization.currentPeriod || 1;
    const periodObj = organization.periods.find(p => p.id === period) || organization.periods[0];
    if (periodObj?.zone_aliases?.[zone]) {
      effectiveZone = periodObj.zone_aliases[zone];
    }
  }

  const handleComplete = async (results) => {
    try {
      if (results.nom035_respuestas && evaluateGuia1(results.nom035_respuestas)) {
        setClinicalPendingResults(results);
        return; // Wait for ClinicalNameForm
      }

      await dbService.saveEvaluation(organization.id, results, effectiveZone);
      clearDraft(token);
      setDraft(null);
      setCompleted(true);
    } catch (err) {
      console.error("Error guardando evaluación:", err);
      if (err.message?.includes('Ya has completado') || err.message?.includes('Sesión no inicializada')) {
        clearDraft(token);
        setDraft(null);
        setAlreadyCompleted(true);
      } else {
        alert("Hubo un error al guardar tus respuestas. Por favor, contacta a soporte.");
      }
    }
  };

  const handleClinicalSubmit = async (name) => {
    try {
      const resultsWithName = { ...clinicalPendingResults, nombre_clinico: name };
      await dbService.saveEvaluation(organization.id, resultsWithName, effectiveZone);
      clearDraft(token);
      setDraft(null);
      setClinicalPendingResults(null);
      setCompleted(true);
    } catch (err) {
      console.error("Error guardando evaluación clínica:", err);
      if (err.message?.includes('Ya has completado') || err.message?.includes('Sesión no inicializada')) {
        clearDraft(token);
        setDraft(null);
        setAlreadyCompleted(true);
        setClinicalPendingResults(null);
      } else {
        alert("Hubo un error al guardar tus respuestas. Por favor, contacta a soporte.");
      }
    }
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-xl text-center border border-red-100">
          <div className="text-red-500 mb-4 text-4xl">⚠️</div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Error</h1>
          <p className="text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (alreadyCompleted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-xl text-center border border-slate-200">
          <div className="text-amber-500 mb-4 text-4xl">🔒</div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Evaluación Completada</h1>
          <p className="text-slate-600">
            Ya has completado y enviado exitosamente esta encuesta durante el periodo actual. ¡Muchas gracias por tu participación!
          </p>
        </div>
      </div>
    );
  }

  if (!organization) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50">Cargando...</div>;
  }

  if (clinicalPendingResults) {
    return (
      <ClinicalNameForm 
        onSubmit={handleClinicalSubmit} 
        onCancel={() => {
          setClinicalPendingResults(null);
          setStarted(false); // Discard evaluation
        }} 
      />
    );
  }

  if (completed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-xl text-center border border-green-100">
          <div className="text-green-500 mb-4 text-4xl">✅</div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">¡Gracias por tu participación!</h1>
          <p className="text-slate-600">
            Tus respuestas han sido registradas de forma confidencial para <strong>{organization.name}</strong>.
            Puedes cerrar esta ventana.
          </p>
        </div>
      </div>
    );
  }

  if (started) {
    return (
      <div className="max-w-3xl mx-auto py-8 px-4 h-screen">
        <Chat 
          onComplete={handleComplete} 
          onExit={() => {
            const currentDraft = getDraft(token);
            setDraft(currentDraft);
            setStarted(false);
          }} 
          organizationName={organization.name} 
          expectedHeadcount={organization.expected_headcount}
          token={token}
          initialMessages={initialChatMessages}
        />
      </div>
    );
  }

  const hasDraft = draft && Array.isArray(draft.messages) && draft.messages.length > 0;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
        <div className="p-6 sm:p-8 text-center">
          <div className="w-16 h-16 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-sm">
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>
          </div>
          
          <h1 className="text-2xl font-bold text-slate-800 mb-1.5">Evaluación de Satisfacción Laboral</h1>
          <h2 className="text-base sm:text-lg font-medium text-primary mb-5">{organization.name}</h2>
          
          <p className="text-slate-600 mb-6 leading-relaxed text-sm sm:text-base">
            Bienvenido a la entrevista conversacional basada en la teoría de los dos factores de Herzberg. 
            Esta evaluación toma aproximadamente <strong>entre 10 y 15 minutos</strong> y es estrictamente confidencial.
          </p>

          {/* Bloque Informativo de Buenas Prácticas */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 mb-6 text-left text-xs sm:text-sm text-slate-600 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-800">Duración:</span> Entre <strong>10 y 15 minutos</strong>. Te sugerimos responderla de corrido y sin distracciones.
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-800">Confidencialidad:</span> Tus respuestas son anónimas y se analizan solo de forma global.
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Save className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-800">Auto-guardado activo:</span> Si cambias de aplicación en tu celular o se recarga tu navegador, tu avance queda respaldado en este dispositivo para que no pierdas tus respuestas.
              </div>
            </div>
          </div>

          {/* Opción de reanudar borrador si existe */}
          {hasDraft ? (
            <div className="bg-amber-50 border border-amber-200/90 rounded-xl p-4 mb-2 text-left animate-fadeIn">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-1.5">
                <History className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Evaluación en progreso detectada</span>
              </div>
              <p className="text-xs text-amber-800 mb-3.5 leading-relaxed">
                Tienes un avance previo guardado en este dispositivo ({draft.userMessageCount || 1} {draft.userMessageCount === 1 ? 'respuesta registrada' : 'respuestas registradas'}). ¿Deseas continuar donde te quedaste?
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={() => {
                    setInitialChatMessages(draft.messages);
                    setStarted(true);
                  }}
                  className="flex-1 bg-primary hover:bg-primary-hover text-white font-medium py-2.5 px-4 rounded-xl text-sm transition-all shadow-sm hover:shadow flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  <span>Continuar donde me quedé</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("¿Seguro que deseas empezar de nuevo? Se descartará el avance anterior.")) {
                      clearDraft(token);
                      setDraft(null);
                      setInitialChatMessages(null);
                      setStarted(true);
                    }
                  }}
                  className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-amber-100/60 rounded-xl text-xs font-medium transition-colors text-center"
                >
                  Empezar desde el inicio
                </button>
              </div>
            </div>
          ) : (
            <button 
              onClick={() => {
                setInitialChatMessages(null);
                setStarted(true);
              }}
              className="w-full bg-primary hover:bg-primary-hover text-white font-semibold py-3.5 px-6 rounded-xl transition-all shadow-md hover:shadow-lg active:scale-[0.98] flex items-center justify-center gap-2 text-base"
            >
              <span>Comenzar Evaluación</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}

        </div>
        <div className="bg-slate-50 p-4 border-t border-slate-100 text-xs text-center text-slate-500">
          Tus respuestas serán analizadas de manera agregada para mejorar la experiencia del empleado en {organization.name}.
        </div>
      </div>
    </div>
  );
}
