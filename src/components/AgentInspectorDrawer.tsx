import React from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  Landmark,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldBan,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AgentSnapshot,
  NetworkEvent,
  ScenarioType,
} from '../types';

export type InspectorTab = 'controls' | 'events' | 'blocked' | 'kb';

interface AgentInspectorDrawerProps {
  open: boolean;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onClose: () => void;
  snapshot: AgentSnapshot;
  selectedEvent: NetworkEvent | null;
  onSelectEvent: (event: NetworkEvent) => void;
  onStart: () => void;
  onStop: () => void;
  onReset: () => void;
  onInjectScenario: (scenario: ScenarioType) => Promise<void>;
  onUnblockIp: (ip: string) => void;
  isInjecting: boolean;
  onNavigateToPortal: () => void;
}

export const AgentInspectorDrawer: React.FC<AgentInspectorDrawerProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  snapshot,
  selectedEvent,
  onSelectEvent,
  onStart,
  onStop,
  onReset,
  onInjectScenario,
  onUnblockIp,
  isInjecting,
  onNavigateToPortal,
}) => {
  if (!open) return null;

  const eventToInspect = selectedEvent ?? snapshot.recentEvents[0] ?? null;

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    { id: 'controls', label: 'Controls & Trace', icon: <Cpu className="w-4 h-4" /> },
    { id: 'events', label: 'Events', icon: <Activity className="w-4 h-4" /> },
    { id: 'blocked', label: 'Blocked IPs', icon: <ShieldBan className="w-4 h-4" /> },
    { id: 'kb', label: 'Knowledge Base', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="NetShield AI Console"
    >
      <div
        className="relative flex flex-col w-full max-w-[740px] h-full border-l border-[#00d9ff]/60 bg-[#020c1f]/98 text-[#e2f2ff] shadow-[-12px_0_40px_rgba(0,180,255,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#00d9ff]/25 gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-wide text-[#00d9ff] leading-tight truncate">
              ShieldX — Autonomous Security Agent
            </h2>
            <p className="text-[11px] font-mono text-[#8bc9ff] mt-0.5 truncate">
              Powered by NetShield AI · Detect. Analyze. Protect. Respond.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close console"
            className="p-2 rounded-md border border-[#00d9ff]/30 text-[#7ceeff] hover:text-white hover:border-[#00d9ff] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2.5 border-b border-[#00d9ff]/20 overflow-x-auto cyber-scroll">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#00d9ff]/20 text-[#66f0ff] border border-[#00d9ff]/60'
                    : 'text-[#8ec5ec] border border-transparent hover:bg-white/5 hover:text-white'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto cyber-scroll px-6 py-5 space-y-6">
          {/* CONTROLS & REASONING TRACE TAB */}
          {activeTab === 'controls' && (
            <>
              <div className="flex flex-wrap items-center gap-2.5 pb-4 border-b border-[#00d9ff]/15">
                {snapshot.running ? (
                  <button
                    type="button"
                    onClick={onStop}
                    className="flex items-center gap-2 px-4 py-2 rounded-md border border-[#ffaa2b]/70 bg-[#ffaa2b]/15 text-[#ffd180] text-sm font-medium hover:bg-[#ffaa2b]/25 transition-colors cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    Pause Agent
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStart}
                    className="flex items-center gap-2 px-4 py-2 rounded-md border border-[#00ff88]/70 bg-[#00ff88]/15 text-[#66ffba] text-sm font-medium hover:bg-[#00ff88]/25 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    Start Agent
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReset}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-[#00d9ff]/35 text-[#a8dcff] text-sm font-medium hover:border-[#00d9ff] hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={onNavigateToPortal}
                  className="ml-auto flex items-center gap-2 px-3.5 py-2 rounded-md border border-[#38bdf8]/55 bg-[#0a2444] text-[#7dd3fc] text-sm font-medium hover:border-[#38bdf8] hover:text-white transition-colors cursor-pointer"
                >
                  <Landmark className="w-4 h-4" />
                  Banking Portal
                </button>
              </div>

              {/* Scenario Triggers */}
              <div>
                <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[#66e5ff] mb-2.5">
                  Scenarios
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    disabled={isInjecting}
                    onClick={() => onInjectScenario('brute_force')}
                    className="flex items-center gap-2.5 p-3 rounded-lg border border-[#ff3b5c]/60 bg-[#ff3b5c]/10 hover:bg-[#ff3b5c]/20 text-left transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ShieldAlert className="w-5 h-5 text-[#ff5c77] shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">Brute-Force Attack</div>
                      <div className="text-xs text-[#ffb3bf]">Repeated failed logins</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isInjecting}
                    onClick={() => onInjectScenario('data_transfer')}
                    className="flex items-center gap-2.5 p-3 rounded-lg border border-[#ff9f1c]/60 bg-[#ff9f1c]/10 hover:bg-[#ff9f1c]/20 text-left transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Zap className="w-5 h-5 text-[#ffba52] shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">Unusual Data Transfer</div>
                      <div className="text-xs text-[#ffdba3]">High-volume transfer</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isInjecting}
                    onClick={() => onInjectScenario('normal')}
                    className="flex items-center gap-2.5 p-3 rounded-lg border border-[#00bfff]/55 bg-[#00bfff]/10 hover:bg-[#00bfff]/20 text-left transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-5 h-5 text-[#4cd4ff] shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">Normal Activity</div>
                      <div className="text-xs text-[#a6e6ff]">Legitimate login</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Latest / Selected Reasoning Trace */}
              {eventToInspect && (
                <div className="space-y-4 pt-3 border-t border-[#00d9ff]/15">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[#66e5ff]">
                      Decision Trace
                    </h3>
                    <span className="font-mono text-xs text-[#8ec5ec]">
                      {eventToInspect.sourceIp} → {eventToInspect.targetIp} · {eventToInspect.protocol}:{eventToInspect.port}
                    </span>
                  </div>

                  <div className="rounded-lg border border-[#00d9ff]/30 bg-[#041430]/75 p-4 space-y-2 text-sm">
                    <div className="font-semibold text-white">{eventToInspect.summary}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[#89c4f0]">
                      <span>{eventToInspect.sourceGeo.city}, {eventToInspect.sourceGeo.country}</span>
                      <span>·</span>
                      <span>Failed: {eventToInspect.failedLogins}</span>
                      <span>·</span>
                      <span>{eventToInspect.dataTransferMB} MB</span>
                      <span>·</span>
                      <span className="text-[#00f59b]">{eventToInspect.actionTaken}</span>
                    </div>
                    <div className="text-xs font-mono text-[#7ceeff] pt-1">
                      {eventToInspect.verificationNote}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-mono uppercase tracking-wider text-[#7cb9e8] mb-1.5">
                      Facts
                    </div>
                    <div className="font-mono text-xs text-[#d6eeff] bg-[#031026] border border-[#00d9ff]/20 rounded-md p-3">
                      {eventToInspect.initialFacts.join('  ∧  ') || 'no_anomaly_facts'}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-mono uppercase tracking-wider text-[#7cb9e8] mb-1.5">
                      Fired Rules
                    </div>
                    <div className="space-y-2">
                      {eventToInspect.firedRules.map((rule) => (
                        <div
                          key={rule.ruleId}
                          className="rounded-md border border-[#00d9ff]/20 bg-[#031026] px-3.5 py-2.5 text-xs font-mono"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[#e0f2fe]">
                            <span className="text-[#00e5ff] font-semibold">{rule.ruleId}</span>
                            <span>IF {rule.antecedents.join(' ∧ ')}</span>
                            <span className="text-[#00f59b]">⇒ {rule.conclusion}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono uppercase tracking-wider text-[#7cb9e8] mb-1.5">
                      <span>State Plan ({eventToInspect.goalState})</span>
                      {eventToInspect.ucsCost !== undefined && (
                        <span className="text-[#00f59b] normal-case">
                          UCS cost: {eventToInspect.ucsCost} · A* cost: {eventToInspect.astarCost}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-y-2 gap-x-1.5 bg-[#031026] border border-[#00d9ff]/20 rounded-md p-3 font-mono text-[11px]">
                      {eventToInspect.planPath.map((step, idx) => (
                        <React.Fragment key={`${step.state}-${idx}`}>
                          <span className="text-[#c8eaff]">
                            {step.state}
                            {step.f !== undefined && (
                              <span className="text-[#69c9ff]"> (g={step.g},h={step.h},f={step.f})</span>
                            )}
                          </span>
                          {idx < eventToInspect.planPath.length - 1 && (
                            <span className="text-[#00f59b]">→</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>

                  {/* Module VIII: Bayesian Risk + Module IV: CSP Checks */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {eventToInspect.bayesianRiskPct !== undefined && (
                      <div className="rounded-md border border-[#00d9ff]/20 bg-[#031026] p-3">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#7cb9e8]">
                          Bayesian Threat Risk
                        </div>
                        <div
                          className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                            eventToInspect.bayesianRiskPct >= 70
                              ? 'text-[#ff5d73]'
                              : eventToInspect.bayesianRiskPct >= 35
                                ? 'text-[#ffba52]'
                                : 'text-[#00f59b]'
                          }`}
                        >
                          {eventToInspect.bayesianRiskPct}%
                        </div>
                        <div className="text-[11px] font-mono text-[#7caed6]">
                          P(Threat | Evidence)
                        </div>
                      </div>
                    )}

                    {eventToInspect.cspChecks && eventToInspect.cspChecks.length > 0 && (
                      <div className="rounded-md border border-[#00d9ff]/20 bg-[#031026] p-3 space-y-1">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#7cb9e8]">
                          CSP Policy Checks
                        </div>
                        {eventToInspect.cspChecks.map((c) => (
                          <div key={c.id} className="text-[11px] font-mono flex items-center justify-between gap-2">
                            <span className="text-[#c8eaff] truncate">{c.id}: {c.label}</span>
                            <span className={c.satisfied ? 'text-[#00f59b]' : 'text-[#ff5d73]'}>
                              {c.satisfied ? 'OK' : 'FAIL'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Module V: Backward Chaining Proof */}
                  {eventToInspect.backwardChainProof && eventToInspect.backwardChainProof.length > 0 && (
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-[#7cb9e8] mb-1.5">
                        Backward Chaining Proof
                      </div>
                      <div className="rounded-md border border-[#00d9ff]/20 bg-[#031026] p-3 space-y-1 font-mono text-[11px] text-[#cfe9ff]">
                        {eventToInspect.backwardChainProof.map((line, idx) => (
                          <div key={idx}>{line}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Module VI: Frame Representation */}
                  {eventToInspect.eventFrame && (
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-[#7cb9e8] mb-1.5">
                        Event Frame ({eventToInspect.eventFrame.frameType})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 rounded-md border border-[#00d9ff]/20 bg-[#031026] p-3 font-mono text-[11px]">
                        {Object.entries(eventToInspect.eventFrame.slots).map(([slot, val]) => (
                          <div key={slot} className="truncate">
                            <span className="text-[#6cb4e8]">{slot}: </span>
                            <span className="text-white">{String(val)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* EVENTS TAB */}
          {activeTab === 'events' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[#66e5ff]">
                  Events ({snapshot.recentEvents.length})
                </h3>
                <div className="flex items-center gap-2">
                  <a
                    href="/api/export?format=csv"
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00d9ff]/45 text-xs font-mono text-[#7ceeff] hover:text-white hover:bg-[#00d9ff]/15 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </a>
                  <a
                    href="/api/export?format=json"
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00f59b]/45 text-xs font-mono text-[#66ffba] hover:text-white hover:bg-[#00f59b]/15 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </a>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#00d9ff]/25">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="bg-[#041838] text-[#7ceeff]">
                    <tr>
                      <th className="py-2.5 px-3">Time</th>
                      <th className="py-2.5 px-3">Source IP</th>
                      <th className="py-2.5 px-3">Scenario</th>
                      <th className="py-2.5 px-3 text-right">Fails / MB</th>
                      <th className="py-2.5 px-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#00d9ff]/12">
                    {snapshot.recentEvents.map((ev) => (
                      <tr
                        key={ev.id}
                        onClick={() => {
                          onSelectEvent(ev);
                          onTabChange('controls');
                        }}
                        className="hover:bg-[#00d9ff]/10 cursor-pointer transition-colors"
                      >
                        <td className="py-2 px-3 text-[#9ecff5] tabular-nums">
                          {Number.isNaN(new Date(ev.timestamp).getTime())
                            ? ev.timeShort
                            : new Date(ev.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                                hour12: false,
                              })}
                        </td>
                        <td className="py-2 px-3 text-white tabular-nums">{ev.sourceIp}</td>
                        <td
                          className={`py-2 px-3 capitalize ${
                            ev.classification === 'threat'
                              ? 'text-[#ff5d73]'
                              : ev.classification === 'suspicious'
                                ? 'text-[#ffba52]'
                                : 'text-[#4cd4ff]'
                          }`}
                        >
                          {ev.scenario.replace('_', ' ')}
                        </td>
                        <td className="py-2 px-3 text-right text-[#cfe9ff] tabular-nums">
                          {ev.failedLogins} / {ev.dataTransferMB}
                        </td>
                        <td className="py-2 px-3 text-[#00f59b]">{ev.actionTaken}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BLOCKED IPS TAB */}
          {activeTab === 'blocked' && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[#66e5ff]">
                Blocked IPs ({snapshot.blockedIps.length})
              </h3>
              {snapshot.blockedIps.length === 0 ? (
                <div className="rounded-lg border border-[#00d9ff]/20 bg-[#031026] p-6 text-center text-sm text-[#8ec5ec]">
                  No blocked IPs.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {snapshot.blockedIps.map((rec) => {
                    const key = rec.blockKey ?? rec.ip;
                    return (
                      <div
                        key={key}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#00f59b]/35 bg-[#041d24]/60 px-4 py-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
                            <span className="text-white font-semibold tabular-nums">{rec.ip}</span>
                            {rec.targetAccount && (
                              <span className="text-xs text-[#7dd3fc]">({rec.targetAccount})</span>
                            )}
                            <span className="text-xs text-[#00f59b]">· Verified</span>
                          </div>
                          <div className="text-xs text-[#9bd6ea] mt-0.5">{rec.reason}</div>
                          <div className="text-xs font-mono text-[#6ca3c7] mt-0.5">
                            {rec.geoLabel} · Dropped: {rec.hitsAfterBlock}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUnblockIp(key)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#ff5d73]/45 text-xs text-[#ff9aa8] hover:bg-[#ff5d73]/15 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Unblock
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* KNOWLEDGE BASE TAB */}
          {activeTab === 'kb' && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[#66e5ff]">
                Rules ({snapshot.rules.length})
              </h3>
              <div className="space-y-2.5">
                {snapshot.rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-lg border border-[#00d9ff]/25 bg-[#031026] px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-white">
                        {rule.id}. {rule.name}
                      </span>
                      <span className="text-xs font-mono text-[#6ce5ff] capitalize">
                        {rule.category}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-xs text-[#d6eeff]">
                      {rule.antecedents.join(' ∧ ')}
                      {rule.negatedAntecedents && rule.negatedAntecedents.length > 0 && (
                        <> ∧ {rule.negatedAntecedents.map((n) => `¬${n}`).join(' ∧ ')}</>
                      )}
                      <span className="text-[#00f59b]"> ⇒ {rule.conclusion}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
