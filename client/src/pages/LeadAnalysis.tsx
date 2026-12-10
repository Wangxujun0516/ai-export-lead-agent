import { useState, useEffect } from 'react';
import { api } from '../api';
import type { Lead, LeadAnalysis } from '../types';
import { Search, Play, Loader2, AlertCircle, FileText, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

interface ScoreDimension {
  score: number;
  max: number;
  reason: string;
}

export default function LeadAnalysisPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [analysis, setAnalysis] = useState<LeadAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [, setMode] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    company_profile: true,
    business_model: false,
    company_type_assessment: false,
    product_relevance: false,
    potential_buyer_fit: true,
    verified_evidence: true,
    unknown_information: true,
    risk_flags: true,
    recommended_next_action: true,
  });

  useEffect(() => {
    loadLeads();
  }, []);

  useEffect(() => {
    if (selectedLead) {
      loadAnalysis(selectedLead.id);
    }
  }, [selectedLead]);

  async function loadLeads() {
    try {
      setLoading(true);
      const res: any = await api.getLeads({ per_page: '50' });
      setLeads(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function loadAnalysis(leadId: number) {
    try {
      const res: any = await api.getAnalysis(leadId);
      const analyses = res.data as LeadAnalysis[];
      setAnalysis(analyses.length > 0 ? analyses[0] : null);
    } catch (err) {
      setAnalysis(null);
    }
  }

  async function runAnalysis() {
    if (!selectedLead) return;
    
    setRunning(true);
    try {
      const res: any = await api.runAnalysis(selectedLead.id);
      setAnalysis(res.data);
      setMode(res.mode);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setRunning(false);
    }
  }

  function toggleSection(key: string) {
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));
  }

  const filteredLeads = leads.filter(l => 
    l.company_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.country.toLowerCase().includes(searchQuery.toLowerCase())
  );

  let scoreBreakdown: Record<string, ScoreDimension> = {};
  if (analysis?.score_breakdown) {
    try {
      scoreBreakdown = JSON.parse(analysis.score_breakdown);
    } catch {}
  }

  const totalMaxScore = Object.values(scoreBreakdown).reduce((sum, d) => sum + d.max, 0);
  const totalScore = Object.values(scoreBreakdown).reduce((sum, d) => sum + d.score, 0);
  void scoreBreakdown; void totalMaxScore; void totalScore;

  function getGrade(score: number) {
    if (score >= 80) return { grade: 'A', color: 'bg-green-100 text-green-700', ring: 'ring-green-500' };
    if (score >= 60) return { grade: 'B', color: 'bg-amber-100 text-amber-700', ring: 'ring-amber-500' };
    return { grade: 'C', color: 'bg-slate-100 text-slate-700', ring: 'ring-slate-500' };
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Lead List */}
      <div className="lg:col-span-1">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="font-semibold text-slate-800 mb-3">选择客户</h3>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search leads..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>
          <div className="max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-slate-400 text-sm">Loading...</div>
            ) : filteredLeads.length === 0 ? (
              <div className="p-8 text-center">
                <FileText size={32} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm text-slate-500">No leads found</p>
                <a href="/find-buyers" className="text-xs text-primary-600 hover:underline mt-2 inline-block">
                  Add your first lead →
                </a>
              </div>
            ) : (
              filteredLeads.map((lead) => {
                const grade = getGrade(lead.lead_score);
                return (
                  <button
                    key={lead.id}
                    onClick={() => setSelectedLead(lead)}
                    className={`w-full text-left p-4 border-b border-slate-100 hover:bg-slate-50 transition-colors ${
                      selectedLead?.id === lead.id ? 'bg-primary-50 border-l-2 border-l-primary-600' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm text-slate-800 truncate">{lead.company_name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{lead.country || 'Unknown'} • {lead.target_product || 'No product'}</p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 rounded text-xs font-semibold ${grade.color}`}>
                        {lead.lead_grade}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Analysis Panel */}
      <div className="lg:col-span-3">
        {!selectedLead ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <AlertCircle size={48} className="mx-auto text-slate-300 mb-4" />
            <h3 className="font-semibold text-slate-700 mb-2">请先选择一个客户</h3>
            <p className="text-sm text-slate-500">从左侧列表选择一个客户进行AI分析</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Lead Header */}
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">{selectedLead.company_name}</h2>
                  <div className="flex items-center gap-3 mt-1 text-sm text-slate-500">
                    {selectedLead.website && (
                      <a href={selectedLead.website} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">
                        {selectedLead.website}
                      </a>
                    )}
                    {selectedLead.country && <span>📍 {selectedLead.country}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {analysis?.is_mock ? (
                    <span className="px-3 py-1 bg-amber-50 text-amber-700 rounded-full text-xs font-medium border border-amber-200">
                      Mock AI
                    </span>
                  ) : (
                    analysis && (
                      <span className="px-3 py-1 bg-green-50 text-green-700 rounded-full text-xs font-medium border border-green-200">
                        Real AI
                      </span>
                    )
                  )}
                  <button
                    onClick={runAnalysis}
                    disabled={running}
                    className="bg-primary-600 text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                  >
                    {running ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                    {running ? 'Analyzing...' : analysis ? '重新分析' : 'Run Analysis'}
                  </button>
                </div>
              </div>
            </div>

            {analysis ? (
              <>
                {/* Score Breakdown */}
                {Object.keys(scoreBreakdown).length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 p-6">
                    <div className="flex items-center gap-4 mb-6">
                      <div className={`w-20 h-20 rounded-full flex items-center justify-center ring-4 ${getGrade(selectedLead.lead_score).ring}`}>
                        <div className="text-center">
                          <p className="text-2xl font-bold text-slate-800">{selectedLead.lead_score}</p>
                          <p className="text-xs text-slate-500">/100</p>
                        </div>
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-800">Lead Score Analysis</h3>
                        <p className="text-sm text-slate-500 mt-1">{analysis.score_reasoning}</p>
                        {analysis.is_mock && (
                          <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                            <AlertCircle size={12} />
                            This score was generated in Mock AI mode
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {Object.entries(scoreBreakdown).map(([key, dim]) => {
                        const pct = Math.round((dim.score / dim.max) * 100);
                        const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                        return (
                          <div key={key} className="bg-slate-50 rounded-lg p-4">
                            <div className="flex justify-between items-center mb-2">
                              <span className="text-sm font-medium text-slate-700">{label}</span>
                              <span className="text-sm font-semibold text-slate-800">{dim.score} / {dim.max}</span>
                            </div>
                            <div className="h-2 bg-slate-200 rounded-full overflow-hidden mb-2">
                              <div 
                                className={`h-full rounded-full transition-all ${
                                  pct >= 70 ? 'bg-green-500' : pct >= 40 ? 'bg-amber-500' : 'bg-slate-400'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-xs text-slate-500">{dim.reason}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Analysis Sections */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="p-6 border-b border-slate-200">
                    <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                      <FileText size={18} className="text-primary-600" />
                      Detailed Analysis Report
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Generated: {new Date(analysis.created_at).toLocaleString()}
                      {analysis.is_mock && ' • ⚠️ Mock AI - information may not be accurate'}
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {[
                      { key: 'company_profile', label: 'Company Profile', content: analysis.company_profile },
                      { key: 'business_model', label: 'Business Model', content: analysis.business_model },
                      { key: 'company_type_assessment', label: 'Company Type Assessment', content: analysis.company_type_assessment },
                      { key: 'product_relevance', label: 'Product Relevance', content: analysis.product_relevance },
                      { key: 'potential_buyer_fit', label: 'Potential Buyer Fit', content: analysis.potential_buyer_fit },
                      { key: 'verified_evidence', label: 'Verified Evidence', content: analysis.verified_evidence },
                      { key: 'unknown_information', label: 'Unknown Information', content: analysis.unknown_information },
                      { key: 'risk_flags', label: '⚠️ Risk Flags', content: analysis.risk_flags },
                      { key: 'recommended_next_action', label: 'Recommended Next Action', content: analysis.recommended_next_action },
                    ].map((section) => {
                      const isOpen = expandedSections[section.key];
                      return (
                        <div key={section.key} className="p-5">
                          <button
                            onClick={() => toggleSection(section.key)}
                            className="w-full flex items-center justify-between text-left"
                          >
                            <span className="font-medium text-sm text-slate-700">{section.label}</span>
                            {isOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                          </button>
                          {isOpen && (
                            <div className="mt-3 text-sm text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50 rounded-lg p-4">
                              {section.content || 'Not available'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Missing Info */}
                {analysis.missing_info && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-6">
                    <h3 className="font-semibold text-amber-800 mb-3">📋 Missing Information to Verify</h3>
                    <ul className="text-sm text-amber-700 space-y-1">
                      {analysis.missing_info.split('\n').map((item, i) => (
                        item.trim() && <li key={i} className="flex items-start gap-2">
                          <span className="text-amber-500 mt-1">•</span>
                          {item.trim()}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <Play size={48} className="mx-auto text-slate-300 mb-4" />
                <h3 className="font-semibold text-slate-700 mb-2">No analysis yet</h3>
                <p className="text-sm text-slate-500 mb-4">Click "Run Analysis" to generate AI-powered buyer research for this lead</p>
                <button
                  onClick={runAnalysis}
                  disabled={running}
                  className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2 mx-auto"
                >
                  {running ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                  {running ? 'Running...' : 'Run Analysis'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
