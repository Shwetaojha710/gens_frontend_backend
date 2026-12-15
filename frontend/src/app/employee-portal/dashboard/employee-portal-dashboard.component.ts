import { AfterViewChecked, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { NgApexchartsModule } from 'ng-apexcharts';
import {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexPlotOptions,
  ApexResponsive,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';
import { Notyf } from 'notyf';
import { EmployeePortalService } from '../services/employee-portal.service';
import { LocationsService } from '../../services/locations.service';
import { EpThemeService } from '../services/ep-theme.service';
import { EpFacePunchComponent } from '../shared/ep-face-punch.component';
import { environment } from '../../../environments/environment';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
type EpDonutOptions = Partial<{
  series: ApexNonAxisChartSeries;
  chart: ApexChart;
  labels: string[];
  colors: string[];
  dataLabels: ApexDataLabels;
  legend: ApexLegend;
  plotOptions: ApexPlotOptions;
  responsive: ApexResponsive[];
}>;

type EpBarOptions = Partial<{
  series: ApexAxisChartSeries;
  chart: ApexChart;
  dataLabels: ApexDataLabels;
  plotOptions: ApexPlotOptions;
  xaxis: ApexXAxis;
  yaxis: ApexYAxis;
  colors: string[];
  fill: ApexFill;
  grid: ApexGrid;
  tooltip: ApexTooltip;
}>;

interface TeamMember {
  employeeId: string;
  employee_name: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  designation: string | null;
  department: string | null;
  branchName: string | null;
  profileImage: string | null;
}

interface TeamDeptGroup {
  departmentName: string;
  members: TeamMember[];
  presentCount: number;
  absentCount: number;
  leaveCount: number;
}

interface TeamBranchGroup {
  branchName: string;
  departments: TeamDeptGroup[];
  total: number;
  presentCount: number;
  absentCount: number;
  leaveCount: number;
  lateCount: number;
}

/** Calendar day index (1–366); stable per day for quote rotation. */
function epDashDayOfYear(): number {
  const d = new Date();
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}

const EP_DASH_QUOTES: ReadonlyArray<{ text: string; author: string }> = [
  { text: 'The way to get started is to quit talking and begin doing.', author: 'Walt Disney' },
  { text: 'Innovation distinguishes between a leader and a follower.', author: 'Steve Jobs' },
  { text: 'Your work is going to fill a large part of your life.', author: 'Steve Jobs' },
  { text: 'Success is not final; failure is not fatal: it is the courage to continue that counts.', author: 'Winston Churchill' },
  { text: 'Quality means doing it right when no one is looking.', author: 'Henry Ford' },
  { text: 'Alone we can do so little; together we can do so much.', author: 'Helen Keller' },
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'Do what you do so well that people will pay to see you do it again.', author: 'Phyllis Diller' },
  { text: 'The future depends on what you do today.', author: 'Mahatma Gandhi' },
  { text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  { text: 'Efficiency is doing things right; effectiveness is doing the right things.', author: 'Peter Drucker' },
  { text: 'A goal without a plan is just a wish.', author: 'Antoine de Saint-Exupéry' },
  { text: 'Do not watch the clock; do what it does. Keep going.', author: 'Sam Levenson' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Opportunities don’t happen. You create them.', author: 'Chris Grosser' },
  { text: 'Discipline is the bridge between goals and accomplishment.', author: 'Jim Rohn' },
  { text: 'Strive not to be a success, but rather to be of value.', author: 'Albert Einstein' },
  { text: 'I find that the harder I work, the more luck I seem to have.', author: 'Thomas Jefferson' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'Small progress is still progress.', author: 'Anonymous' },
  { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
  { text: 'The expert in anything was once a beginner.', author: 'Helen Hayes' },
  { text: 'Good teams build good products.', author: 'Anonymous' },
  { text: 'Clarity comes from engagement, not thought.', author: 'Marie Forleo' },
];

const EP_DASH_MOTIVATIONS: readonly string[] = [
  'You bring something unique to the team—thank you for showing up with intention today.',
  'One focused hour beats a full day of distraction. You’ve got this.',
  'Celebrate small wins—they add up to big outcomes.',
  'Your effort today plants seeds for tomorrow’s results.',
  'Be kind to yourself while you pursue excellence.',
  'Progress over perfection. Keep moving forward.',
  'Your collaboration makes the workplace better for everyone.',
  'Take a breath, prioritize, then tackle the next step.',
  'Consistency beats intensity. Steady work wins.',
  'You’re allowed to learn on the job—that’s how growth happens.',
  'Clear communication saves time—your clarity matters.',
  'Energy follows attention. Aim it at what matters most.',
  'Trust the process; you’re building skills every day.',
  'A short walk or stretch can reset your focus—try it.',
  'Finish one meaningful task before opening the next distraction.',
  'Your calm presence helps others stay steady too.',
  'Ask for help early—it’s a strength, not a weakness.',
  'Document wins today—you’ll thank yourself later.',
  'Balance ambition with rest; both fuel performance.',
  'You don’t need to do everything—just the next right thing.',
  'Gratitude shifts perspective. Name one thing going well.',
  'Ship something small today. Momentum builds confidence.',
  'Listen actively in your next meeting—it builds trust fast.',
  'Protect deep-work blocks; they’re where real progress lives.',
];

const EP_DASH_TIPS: readonly string[] = [
  'Try the two-minute rule: if it takes less than two minutes, do it now.',
  'Block 25 minutes for one task, then a 5-minute break (Pomodoro).',
  'Mute notifications during your top priority block.',
  'End the day by writing tomorrow’s first task.',
  'Stand and stretch every hour—your back will thank you.',
  'Reply to email in batches instead of all day.',
  'Keep water at your desk—hydration helps focus.',
  'Clarify the goal before you start the work.',
  'Say no to one low-value meeting this week.',
  'Use a single to-do list—scattered lists create stress.',
  'Start hard tasks when your energy is highest.',
  'Turn big tasks into three concrete next steps.',
  'Review yesterday’s notes before new work.',
  'Close unused browser tabs—mental clutter is real.',
  'Praise a colleague in public; it lifts the whole team.',
  'Leave slack messages with clear next actions.',
  'Schedule thinking time, not only meeting time.',
  'File documents with a consistent naming pattern.',
  'Back up important files before Friday.',
  'Dim your screen slightly in the evening to reduce strain.',
  'Voice-message yourself a reminder—quick capture wins.',
  'Read for 10 minutes on a skill you want to grow.',
  'Declutter your desk for five minutes—clear space, clear mind.',
  'Share knowledge in a short doc—teaching reinforces learning.',
  'Plan breaks—they’re part of productivity, not a distraction.',
];

@Component({
  selector: 'app-employee-portal-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NgApexchartsModule, EpFacePunchComponent],
  templateUrl: './employee-portal-dashboard.component.html',
  styleUrls: ['./employee-portal-dashboard.component.css'],
})
export class EmployeePortalDashboardComponent implements OnInit, OnDestroy, AfterViewChecked {
  /** Light / dark theme (top-bar toggle) — charts re-render with matching colours. */
  isDark = false;
  private themeSub?: Subscription;

  loading = true;
  chartsLoading = true;
  profileLoading = true;
  marking = false;
  daily: Record<string, unknown> | null = null;
  /** All leave rows for current month (stats + table). */
  leavesAll: unknown[] = [];
  profile: Record<string, unknown> | null = null;
  payslipChecked = false;
  payslipHasData = false;
  /** Full year list from API (dashboard card filters locally). */
  holidaysRaw: Record<string, unknown>[] = [];
  /** `null` = all holiday types */
  holidayTypeFilter: string | null = null;
  attendanceSummary: Record<string, unknown> | null = null;
  /** Current month attendance rows (dashboard calendar, KPIs, charts). */
  monthAttendanceRows: Record<string, unknown>[] = [];
  photoFailed = false;
  /** Payroll-aligned late / allowance preview from `get-monthly-attendance` (master attendance settings). */
  latePayrollPreview: Record<string, unknown> | null = null;
  donutOptions: EpDonutOptions = {};
  hoursChartOptions: EpBarOptions = {};
  private notyf = new Notyf();
  /** Logged-in employee (portal); used to filter leave list to self only. */
  private myEmployeeId = '';
  /** Upcoming leave (API: fromDate after reference date); split for dashboard. */
  upcomingLeavesLoading = false;
  upcomingMyLeaves: Record<string, unknown>[] = [];
  upcomingTeamLeaves: Record<string, unknown>[] = [];
  /** Per leave type from get-emp-leave-list */
  leaveBalancesLoading = false;
  leaveBalances: Record<string, unknown>[] = [];
  /** Team attendance (manager / director / teamLeader) */
  teamAttendanceLoading = false;
  teamAttendanceRaw: Record<string, unknown>[] = [];
  teamBranchGroups: TeamBranchGroup[] = [];
  teamBranchNames: string[] = ['All'];
  teamBranchFilter = 'All';
  private teamBranchIdMap: Map<string, string> = new Map();
  expandedTeamBranches: Set<string> = new Set();
  teamDetailPanel: { title: string; members: TeamMember[] } | null = null;
  leavesActionLoading: Set<string> = new Set();
  teamReimbursements: Record<string, unknown>[] = [];
  teamReimbLoading = false;
  reimbActionLoading: Set<string> = new Set();
  userRole = '';
  userBranchId = '';

  // ── Chatbot ──────────────────────────────────────────────────────────────
  isChatOpen = false;
  chatMessages: { role: 'user' | 'bot'; text: string }[] = [];
  chatInput = '';
  chatLoading = false;
  isListening = false;
  micLang: 'hi-IN' | 'en-IN' = 'hi-IN';
  recordingLabel = '● Listening…';
  private recognition: any = null;
  private readonly CHAT_API = environment.chatApiUrl;

  private greetingText(): string {
    return this.micLang === 'hi-IN' ? 'नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ?' : 'Hi! How can I help you today?';
  }

  canMarkWebAttendance(): boolean {
    return this.profile?.['isofflineAtt'] == true;
  }

  toggleChat(): void {
    const wasOpen = this.isChatOpen;
    this.isChatOpen = !this.isChatOpen;

    if (wasOpen && !this.isChatOpen) {
      if (this.isListening) {
        this.toggleMic();
      }
      this.chatMessages = [];
      this.chatInput = '';
    }

    if (this.isChatOpen && this.chatMessages.length === 0) {
      this.chatMessages.push({ role: 'bot', text: this.greetingText() });
    }
    if (this.isChatOpen) {
      this.shouldScroll = true;
    }
  }

  switchLang(): void {
    this.micLang = this.micLang === 'hi-IN' ? 'en-IN' : 'hi-IN';
    if (this.chatMessages.length === 1 && this.chatMessages[0].role === 'bot') {
      this.chatMessages[0] = { role: 'bot', text: this.greetingText() };
    }
  }
   @ViewChild('chatBody') chatBody!: ElementRef;

  private shouldScroll = false;

  ngAfterViewChecked(): void {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  private scrollToBottom(): void {
    try {
      const element = this.chatBody.nativeElement;
      element.scrollTop = element.scrollHeight;
    } catch (err) {}
  }

  sendChatMessage(): void {
    const text = this.chatInput.trim();
    if (!text || this.chatLoading) return;
    this.chatMessages.push({ role: 'user', text });
    this.chatInput = '';
    this.chatLoading = true;
    this.shouldScroll = true;

    let tenantId = '';
    try {
      const t = JSON.parse(localStorage.getItem('empPortalTenant') || '{}') as { id?: string };
      tenantId = t.id != null ? String(t.id) : '';
    } catch {
      tenantId = '';
    }
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'X-Tenant-Id': tenantId,
    });

    const lang = this.micLang === 'hi-IN' ? 'hi' : 'en';
    this.http
      .post<{ answer?: string; reply?: string; message?: string; response?: string }>(
        this.CHAT_API,
        { employee_id: this.myEmployeeId || 'guest', message: text, lang },
        { headers },
      )
      .subscribe({
        next: (res) => {
          const fallback = this.micLang === 'hi-IN' ? 'हो गया!' : 'Done!';
          const reply = res.answer ?? res.reply ?? res.message ?? res.response ?? fallback;
          this.chatMessages.push({ role: 'bot', text: reply });
          this.chatLoading = false;
          this.shouldScroll = true;
        },
        error: () => {
          const errText = this.micLang === 'hi-IN'
            ? 'क्षमा करें, कुछ गड़बड़ हो गई। कृपया फिर से प्रयास करें।'
            : 'Sorry, something went wrong. Please try again.';
          this.chatMessages.push({ role: 'bot', text: errText });
          this.chatLoading = false;
          this.shouldScroll = true;
        },
      });
  }

  onChatKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendChatMessage();
    }
  }

  /**
   * Angular's ngModel re-writes the input's `.value` after every keystroke,
   * which resets the caret to the end even when the string is unchanged —
   * very noticeable when editing mid-text (e.g. Hindi transliteration).
   * Restore the caret the user actually had, right after that rewrite.
   */
  preserveCaret(el: HTMLInputElement): void {
    const { selectionStart, selectionEnd } = el;
    Promise.resolve().then(() => {
      if (document.activeElement === el) {
        el.setSelectionRange(selectionStart, selectionEnd);
      }
    });
  }

  toggleMic(): void {
    if (this.isListening) {
      this.isListening = false;
      this.recordingLabel = this.micLang === 'hi-IN' ? '● सुन रहा हूँ…' : '● Listening…';
      this.recognition?.stop();
      return;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      this.notyf.error('Speech recognition is not supported in this browser. Use Chrome or Edge.');
      return;
    }

    this.recognition = new SR();
    this.recognition.lang = this.micLang;
    this.recognition.interimResults = true;
    this.recognition.continuous = true;
    this.recognition.maxAlternatives = 5;

    this.isListening = true;
    this.chatInput = '';
    this.recordingLabel = '● Listening…';
    let finalText = '';
    let lowConfidenceWarned = false;
    const LOW_CONFIDENCE_THRESHOLD = 0.5;

    this.recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        // Pick the highest-confidence alternative instead of always [0] —
        // hi-IN in particular returns weak/garbled top picks for code-mixed speech.
        let best = result[0];
        for (let a = 1; a < result.length; a++) {
          if ((result[a].confidence || 0) > (best.confidence || 0)) best = result[a];
        }
        if (result.isFinal) {
          finalText += best.transcript + ' ';
          if (this.micLang === 'hi-IN' && best.confidence > 0 && best.confidence < LOW_CONFIDENCE_THRESHOLD && !lowConfidenceWarned) {
            lowConfidenceWarned = true;
            this.notyf.error('Hindi voice recognition sounded unclear — please check the text before sending.');
          }
        } else {
          interim = best.transcript;
        }
      }
      this.chatInput = (finalText + interim).trim();
      const listeningFallback = this.micLang === 'hi-IN' ? 'सुन रहा हूँ…' : 'Listening…';
      this.recordingLabel = `● ${this.chatInput || listeningFallback}`;
    };

    this.recognition.onerror = (event: any) => {
      if (event.error === 'no-speech' || event.error === 'network') return;
      this.isListening = false;
      this.recordingLabel = this.micLang === 'hi-IN' ? '● सुन रहा हूँ…' : '● Listening…';
      if (event.error === 'not-allowed') {
        this.notyf.error('Microphone access denied. Allow mic in browser settings and reload.');
      } else {
        this.notyf.error('Mic error: ' + event.error);
      }
    };

    this.recognition.onend = () => {
      if (this.isListening) {
        try { this.recognition.start(); } catch { /* ignore */ }
      }
    };

    try {
      this.recognition.start();
    } catch {
      this.isListening = false;
      this.notyf.error('Could not start microphone.');
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  constructor(
    private api: EmployeePortalService,
    private http: HttpClient,
    private sanitizer: DomSanitizer,
    private location: LocationsService,
    private themeSvc: EpThemeService,
  ) {}

  ngOnDestroy(): void {
    this.themeSub?.unsubscribe();
  }

  /** Branch IDs this user may see (director multi-branch / primary). */
  private accessibleBranchIds: string[] = [];
  /** True when emp.branchIds was explicitly assigned (not just home branchId). */
  private hasExplicitBranchIds = false;

  ngOnInit(): void {
    this.isDark = this.themeSvc.isDark;
    this.themeSub = this.themeSvc.theme$.subscribe((t) => {
      const dark = t === 'dark';
      if (dark === this.isDark) return;
      this.isDark = dark;
      if (!this.chartsLoading) this.buildCharts(this.monthAttendanceRows);
    });
    try {
      const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}') as {
        id?: string;
        role?: string;
        branchId?: string;
        branchIds?: string[] | string | null;
      };
      this.myEmployeeId = u.id != null ? String(u.id) : '';
      this.userRole = u.role != null ? String(u.role).toLowerCase().trim() : '';
      this.userBranchId = u.branchId != null ? String(u.branchId) : '';
      this.hasExplicitBranchIds =
        (Array.isArray(u.branchIds) && u.branchIds.length > 0) ||
        (typeof u.branchIds === 'string' && u.branchIds.trim().length > 0 && u.branchIds !== 'null');
      this.accessibleBranchIds = this.normalizeAccessibleBranchIds(u.branchIds, u.branchId);
    } catch {
      this.myEmployeeId = '';
    }
    this.refresh();
    if (this.showTeamAttendance) {
      if (this.isBranchView) {
        this.loadTenantBranches();
      }
      this.loadTeamAttendance();
    }
    if (this.showManagerActions) {
      this.loadTeamReimbursements();
    }
  }

  private normalizeAccessibleBranchIds(
    raw: string[] | string | null | undefined,
    primary?: string | null,
  ): string[] {
    let ids: string[] = [];
    if (Array.isArray(raw)) ids = raw.map(String).filter(Boolean);
    else if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) ids = parsed.map(String).filter(Boolean);
        else ids = [raw];
      } catch {
        ids = [raw];
      }
    }
    ids = [...new Set(ids)];
    if (!ids.length && primary) ids = [String(primary)];
    return ids;
  }

  /** Director always; others only when branchIds explicitly assigned. */
  private get scopeBranchesToAccess(): boolean {
    return this.userRole === 'director' || this.hasExplicitBranchIds;
  }

  get showTeamAttendance(): boolean {
    return ['manager', 'director', 'teamleader'].includes(this.userRole);
  }

  get isBranchView(): boolean {
    return this.userRole === 'manager' || this.userRole === 'director';
  }

  private refreshTeamBranchNames(): void {
    // fallback: derive from attendance data if tenant branch load failed
    this.teamBranchIdMap.clear();
    for (const r of this.teamAttendanceRaw) {
      const name = String(r['branchName'] || 'Unknown');
      const id = String(r['branchId'] || '');
      if (this.scopeBranchesToAccess && this.accessibleBranchIds.length && id
        && !this.accessibleBranchIds.includes(id)) {
        continue;
      }
      if (id && !this.teamBranchIdMap.has(name)) {
        this.teamBranchIdMap.set(name, id);
      }
    }
    this.teamBranchNames = ['All', ...this.teamBranchIdMap.keys()];
  }

  loadTenantBranches(): void {
    this.api.getTenantBranches().subscribe({
      next: (branches) => {
        let list = Array.isArray(branches) ? branches : [];
        // Never show branches outside assigned access (director / branchIds)
        if (this.scopeBranchesToAccess && this.accessibleBranchIds.length) {
          list = list.filter((b) => this.accessibleBranchIds.includes(String(b.id)));
        }
        if (list.length === 0) return;
        this.teamBranchIdMap.clear();
        for (const b of list) {
          this.teamBranchIdMap.set(b.name, b.id);
        }
        this.teamBranchNames = ['All', ...list.map((b) => b.name)];
      },
      error: () => { /* pills fall back to attendance-derived list */ },
    });
  }

  loadTeamAttendance(): void {
    this.teamAttendanceLoading = true;
    const filter = this.isBranchView ? 'All' : undefined;
    this.api.getTeamsAttendance(filter).subscribe({
      next: (rows) => {
        let scoped = rows;
        if (this.scopeBranchesToAccess && this.accessibleBranchIds.length) {
          scoped = rows.filter((r) => {
            const id = String(r['branchId'] || '');
            return !id || this.accessibleBranchIds.includes(id);
          });
        }
        this.teamAttendanceRaw = scoped;
        if (this.teamBranchNames.length <= 1) {
          this.refreshTeamBranchNames();
        }
        // Only seed accessible branch chips — not entire tenant
        const required = this.isBranchView ? [...this.teamBranchIdMap.keys()] : undefined;
        this.teamBranchGroups = this.buildBranchGroups(scoped, required);
        this.teamAttendanceLoading = false;
        if (this.teamBranchGroups.length > 0) {
          this.expandedTeamBranches.add(this.teamBranchGroups[0].branchName);
        }
      },
      error: () => {
        this.teamAttendanceRaw = [];
        this.teamBranchGroups = [];
        this.teamAttendanceLoading = false;
      },
    });
  }

  onTeamBranchFilterChange(branchName: string): void {
    if (this.teamBranchFilter === branchName || this.teamAttendanceLoading) return;
    this.teamBranchFilter = branchName;
    this.expandedTeamBranches.clear();
    this.teamDetailPanel = null;
    this.teamAttendanceLoading = true;

    const branchId = branchName === 'All' ? 'All' : (this.teamBranchIdMap.get(branchName) ?? 'All');

    this.api.getTeamsAttendance(branchId).subscribe({
      next: (rows) => {
        let scoped = rows;
        if (this.scopeBranchesToAccess && this.accessibleBranchIds.length) {
          scoped = rows.filter((r) => {
            const id = String(r['branchId'] || '');
            return !id || this.accessibleBranchIds.includes(id);
          });
        }
        this.teamAttendanceRaw = scoped;
        // Keep assigned-branch pills; do not rebuild from full tenant
        if (branchName === 'All' && this.teamBranchIdMap.size === 0) {
          this.refreshTeamBranchNames();
        }
        const required = branchName === 'All'
          ? [...this.teamBranchIdMap.keys()]
          : [branchName];
        this.teamBranchGroups = this.buildBranchGroups(scoped, required);
        if (this.teamBranchGroups.length > 0) {
          this.expandedTeamBranches.add(this.teamBranchGroups[0].branchName);
        }
        this.teamAttendanceLoading = false;
      },
      error: () => {
        this.teamAttendanceLoading = false;
      },
    });
  }

  private buildBranchGroups(rows: Record<string, unknown>[], requiredBranches?: string[]): TeamBranchGroup[] {
    const branchMap = new Map<string, TeamMember[]>();
    // Pre-seed required branches so 0-member branches still appear
    for (const name of (requiredBranches ?? [])) {
      branchMap.set(name, []);
    }
    for (const r of rows) {
      const bn = String(r['branchName'] || 'Unknown');
      if (!branchMap.has(bn)) branchMap.set(bn, []);
      branchMap.get(bn)!.push(r as unknown as TeamMember);
    }
    return Array.from(branchMap.entries()).map(([branchName, members]) => {
      const deptMap = new Map<string, TeamMember[]>();
      for (const m of members) {
        const dn = m.department || 'Unknown';
        if (!deptMap.has(dn)) deptMap.set(dn, []);
        deptMap.get(dn)!.push(m);
      }
      const departments: TeamDeptGroup[] = Array.from(deptMap.entries()).map(([departmentName, dm]) => ({
        departmentName,
        members: dm,
        presentCount: dm.filter((x) => this.isPresent(x.status)).length,
        absentCount: dm.filter((x) => x.status === 'Absent').length,
        leaveCount: dm.filter((x) => x.status.toLowerCase().includes('leave')).length,
      }));
      const total = members.length;
      const presentCount = members.filter((x) => this.isPresent(x.status)).length;
      const absentCount = members.filter((x) => x.status === 'Absent').length;
      const leaveCount = members.filter((x) => x.status.toLowerCase().includes('leave')).length;
      const lateCount = members.filter((x) => x.status.toLowerCase().startsWith('late')).length;
      return { branchName, departments, total, presentCount, absentCount, leaveCount, lateCount };
    });
  }

  private isPresent(status: string): boolean {
    const s = status.toLowerCase();
    return s === 'on time' || s.startsWith('late');
  }

  toggleTeamBranch(name: string): void {
    if (this.expandedTeamBranches.has(name)) {
      this.expandedTeamBranches.delete(name);
    } else {
      this.expandedTeamBranches.add(name);
    }
  }

  isTeamBranchExpanded(name: string): boolean {
    return this.expandedTeamBranches.has(name);
  }

  showPresentDetail(bg: TeamBranchGroup, event: Event): void {
    event.stopPropagation();
    const members = bg.departments.flatMap((d) => d.members).filter((m) => this.isPresent(m.status));
    this.teamDetailPanel = { title: `Present · ${bg.branchName}`, members };
  }

  showLeaveDetail(bg: TeamBranchGroup, event: Event): void {
    event.stopPropagation();
    const members = bg.departments.flatMap((d) => d.members).filter((m) => m.status.toLowerCase().includes('leave'));
    this.teamDetailPanel = { title: `On Leave · ${bg.branchName}`, members };
  }

  showAbsentDetail(bg: TeamBranchGroup, event: Event): void {
    event.stopPropagation();
    const members = bg.departments.flatMap((d) => d.members).filter((m) => m.status === 'Absent');
    this.teamDetailPanel = { title: `Absent · ${bg.branchName}`, members };
  }

  showLateDetail(bg: TeamBranchGroup, event: Event): void {
    event.stopPropagation();
    const members = bg.departments.flatMap((d) => d.members).filter((m) => m.status.toLowerCase().startsWith('late'));
    this.teamDetailPanel = { title: `Late · ${bg.branchName}`, members };
  }

  closeTeamDetail(): void {
    this.teamDetailPanel = null;
  }

  get showManagerActions(): boolean {
    return this.userRole === 'manager' || this.userRole === 'director';
  }

  isLeaveActionable(row: unknown): boolean {
    const r = row as Record<string, unknown>;
    const s = String(r['status'] ?? '').toLowerCase().trim();
    return s === 'pending' || s === 'recommended';
  }

  isLeaveActionLoading(row: unknown): boolean {
    const r = row as Record<string, unknown>;
    return this.leavesActionLoading.has(String(r['id'] ?? ''));
  }

  approveTeamLeave(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id || this.leavesActionLoading.has(id)) return;
    this.leavesActionLoading.add(id);
    this.api.approveLeave(id).subscribe({
      next: () => {
        this.leavesActionLoading.delete(id);
        r['status'] = 'approved';
        this.notyf.success('Leave approved');
      },
      error: (err: Error) => {
        this.leavesActionLoading.delete(id);
        this.notyf.error(err.message || 'Could not approve leave');
      },
    });
  }

  rejectTeamLeave(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id || this.leavesActionLoading.has(id)) return;
    this.leavesActionLoading.add(id);
    this.api.declineLeave(id).subscribe({
      next: () => {
        this.leavesActionLoading.delete(id);
        r['status'] = 'rejected';
        this.notyf.success('Leave rejected');
      },
      error: (err: Error) => {
        this.leavesActionLoading.delete(id);
        this.notyf.error(err.message || 'Could not reject leave');
      },
    });
  }

  loadTeamReimbursements(): void {
    this.teamReimbLoading = true;
    this.api.getTeamReimbursements().subscribe({
      next: (rows) => {
        this.teamReimbursements = rows;
        this.teamReimbLoading = false;
      },
      error: () => {
        this.teamReimbursements = [];
        this.teamReimbLoading = false;
      },
    });
  }

  isReimbActionable(row: unknown): boolean {
    const r = row as Record<string, unknown>;
    const s = String(r['status'] ?? '').toLowerCase().trim();
    return s === 'pending';
  }

  isReimbActionLoading(row: unknown): boolean {
    const r = row as Record<string, unknown>;
    return this.reimbActionLoading.has(String(r['id'] ?? ''));
  }

  reimbStatusPillClass(status: unknown): string {
    const s = String(status ?? '').toLowerCase().trim();
    if (s === 'approved') return 'ep-dash-status ep-dash-status--ok';
    if (s === 'rejected') return 'ep-dash-status ep-dash-status--bad';
    return 'ep-dash-status ep-dash-status--warn';
  }

  approveTeamReimb(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id || this.reimbActionLoading.has(id)) return;
    this.reimbActionLoading.add(id);
    this.api.updateAppReimbursementStatus(id, 'approved').subscribe({
      next: () => {
        this.reimbActionLoading.delete(id);
        r['status'] = 'approved';
        this.notyf.success('Reimbursement approved');
      },
      error: (err: Error) => {
        this.reimbActionLoading.delete(id);
        this.notyf.error(err.message || 'Could not approve reimbursement');
      },
    });
  }

  rejectTeamReimb(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id || this.reimbActionLoading.has(id)) return;
    this.reimbActionLoading.add(id);
    this.api.updateAppReimbursementStatus(id, 'rejected').subscribe({
      next: () => {
        this.reimbActionLoading.delete(id);
        r['status'] = 'rejected';
        this.notyf.success('Reimbursement rejected');
      },
      error: (err: Error) => {
        this.reimbActionLoading.delete(id);
        this.notyf.error(err.message || 'Could not reject reimbursement');
      },
    });
  }

  teamMemberStatusClass(status: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'on time') return 'ep-dash-status ep-dash-status--ok';
    if (s.startsWith('late')) return 'ep-dash-status ep-dash-status--warn';
    if (s.includes('leave')) return 'ep-dash-status ep-dash-status--neutral';
    if (s === 'holiday') return 'ep-dash-status ep-dash-status--muted';
    return 'ep-dash-status ep-dash-status--bad';
  }

  teamMemberInitials(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return 'TM';
  }

  get teamPresentMembers(): TeamMember[] {
    const all = this.teamBranchGroups.flatMap((b) => b.departments.flatMap((d) => d.members));
    return all.filter((m) => this.isPresent(m.status)).slice(0, 8);
  }

  get teamAbsentLeaveMembers(): TeamMember[] {
    const all = this.teamBranchGroups.flatMap((b) => b.departments.flatMap((d) => d.members));
    return all.filter((m) => !this.isPresent(m.status)).slice(0, 8);
  }

  get greeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  get displayName(): string {
    const p = this.profile;
    if (p) {
      const n = [p['firstName'], p['lastName']].filter(Boolean).join(' ').trim();
      if (n) return n;
    }
    try {
      const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}') as {
        firstName?: string;
        lastName?: string;
      };
      const n = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
      return n || 'Employee';
    } catch {
      return 'Employee';
    }
  }

  /** Two-letter avatar for the profile tile. */
  get displayInitials(): string {
    const name = this.displayName.trim();
    if (!name || name === 'Employee') return 'EP';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  get showPhoto(): boolean {
    return !!this.photoSrc && !this.photoFailed;
  }

  get photoSrc(): string | null {
    const raw = this.profile?.['profileImage'];
    const path = raw != null && String(raw).trim() !== '' ? String(raw).trim() : '';
    if (!path || path === 'null' || path === 'undefined' || path.endsWith('/')) return null;
    if (/^https?:\/\//i.test(path)) return path;
    const base = this.fileBase();
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}`;
  }

  onPhotoError(): void {
    this.photoFailed = true;
  }

  private fileBase(): string {
    const fromLs = localStorage.getItem('empPortalBaseUrl');
    if (fromLs?.trim()) return fromLs.replace(/\/$/, '');
    return environment.apiUrl.replace(/\/?api\/?$/i, '').replace(/\/$/, '');
  }

  get monthAttStats(): {
    total: number;
    onTime: number;
    late: number;
    absent: number;
    weekOff: number;
    leave: number;
  } {
    const acc = {
      onTime: 0,
      late: 0,
      absent: 0,
      weekOff: 0,
      holiday: 0,
      leave: 0,
      halfDay: 0,
      other: 0,
    };
    for (const r of this.monthAttendanceRows) {
      const cat = this.statusCategory(String(r['status'] ?? ''));
      switch (cat) {
        case 'onTime':
          acc.onTime++;
          break;
        case 'late':
          acc.late++;
          break;
        case 'absent':
          acc.absent++;
          break;
        case 'weekOff':
          acc.weekOff++;
          break;
        case 'holiday':
          acc.holiday++;
          break;
        case 'leave':
          acc.leave++;
          break;
        case 'halfDay':
          acc.halfDay++;
          break;
        default:
          acc.other++;
      }
    }
    return {
      total: this.monthAttendanceRows.length,
      onTime: acc.onTime + acc.halfDay,
      late: acc.late,
      absent: acc.absent,
      weekOff: acc.weekOff + acc.holiday,
      leave: acc.leave,
    };
  }

  get calendarMonthLabel(): string {
    return new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  get overviewLegend(): { label: string; count: number; pct: string; color: string }[] {
    const st = this.monthAttStats;
    const total = st.total || 1;
    const rows = [
      { label: 'Present', count: st.onTime, color: '#22c55e' },
      { label: 'Absent', count: st.absent, color: '#ef4444' },
      { label: 'Late', count: st.late, color: '#f59e0b' },
      { label: 'Leave', count: st.leave, color: '#a855f7' },
      { label: 'Weekly Off', count: st.weekOff, color: this.isDark ? '#cbd5e1' : '#c7ced9' },
    ];
    return rows.map((r) => ({
      ...r,
      pct: ((r.count / total) * 100).toFixed(1) + '%',
    }));
  }

  readonly calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

  /** Today's date (for the Today's Attendance card). */
  readonly todayDate = new Date();

  get calendarCells(): {
    day: number | null;
    iso?: string;
    category: string;
    isToday: boolean;
  }[] {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const first = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0).getDate();
    const startPad = first.getDay();
    const byDate = new Map<string, string>();
    for (const r of this.monthAttendanceRows) {
      const iso = this.rowDateIso(r);
      if (iso) byDate.set(iso, this.calendarCategoryFromStatus(String(r['status'] ?? '')));
    }
    const cells: {
      day: number | null;
      iso?: string;
      category: string;
      isToday: boolean;
    }[] = [];
    for (let i = 0; i < startPad; i++) {
      cells.push({ day: null, category: 'empty', isToday: false });
    }
    for (let day = 1; day <= lastDay; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isToday =
        day === now.getDate() && m === now.getMonth() && y === now.getFullYear();
      const category = byDate.get(iso) ?? (isToday ? 'today' : 'none');
      cells.push({ day, iso, category, isToday });
    }
    return cells;
  }

  get totalWorkingHoursLabel(): string {
    const fromApi = this.attendanceSummary?.['totalWorkingHours'];
    if (fromApi != null && String(fromApi).trim()) return String(fromApi);
    const fromApiLabel = this.attendanceSummary?.['totalWorkingHoursLabel'];
    if (fromApiLabel != null && String(fromApiLabel).trim()) return String(fromApiLabel);
    let total = 0;
    for (const r of this.monthAttendanceRows) {
      const h = this.parseDayHours(r);
      if (h != null && h > 0) total += h;
    }
    if (total <= 0) return '0 hr 0 min';
    const totalMin = Math.round(total * 60);
    return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
  }

  get avgWorkingHoursLabel(): string {
    const fromApi = this.attendanceSummary?.['averageWorkingHours'];
    if (fromApi != null && String(fromApi).trim()) return String(fromApi);
    let total = 0;
    let count = 0;
    for (const r of this.monthAttendanceRows) {
      const h = this.parseDayHours(r);
      if (h != null && h > 0) {
        total += h;
        count++;
      }
    }
    if (count <= 0) return '—';
    const avg = total / count;
    const totalMin = Math.round(avg * 60);
    return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
  }

  get attendanceRateLabel(): string {
    const v = this.attendanceSummary?.['onTimePercentage'];
    if (v != null && String(v).trim()) {
      const s = String(v).trim();
      return s.includes('%') ? s : `${s}%`;
    }
    const wd = Number(this.attendanceSummary?.['workingDays']);
    const pd = Number(this.attendanceSummary?.['presentDays']);
    if (Number.isFinite(wd) && wd > 0 && Number.isFinite(pd)) {
      return `${((pd / wd) * 100).toFixed(1)}%`;
    }
    const st = this.monthAttStats;
    if (!st.total) return '—';
    const present = st.onTime + st.late;
    return `${((present / st.total) * 100).toFixed(1)}%`;
  }

  get todayStatusCategory(): string {
    return this.statusCategory(String(this.daily?.['status'] ?? ''));
  }

  get isTodayOffDay(): boolean {
    const cat = this.todayStatusCategory;
    return cat === 'weekOff' || cat === 'holiday';
  }

  get todayWorkingHoursLabel(): string {
    if (!this.daily) return '—';
    for (const key of ['workedHoursLabel', 'working_hours_label', 'total_hours_label']) {
      const v = this.daily[key];
      if (v != null && String(v).trim() && String(v).trim() !== '0 hr 0 min') {
        return String(v).trim();
      }
    }
    for (const key of ['workedHours', 'working_hours', 'total_hours']) {
      const h = Number(this.daily[key]);
      if (Number.isFinite(h) && h > 0) {
        const totalMin = Math.round(h * 60);
        return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
      }
    }
    const parsed = this.parseDayHours({
      checkIn: this.daily['check_in_time'],
      checkOut: this.daily['check_out_time'],
      workedHours: this.daily['workedHours'],
    });
    if (parsed != null && parsed > 0) {
      const totalMin = Math.round(parsed * 60);
      return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
    }
    return '—';
  }

  get upcomingHolidaysOnly(): Record<string, unknown>[] {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return [...this.holidaysRaw]
      .filter((h) => {
        const d = new Date(String(h['date']));
        return !Number.isNaN(+d) && d >= start;
      })
      .sort((a, b) => new Date(String(a['date'])).getTime() - new Date(String(b['date'])).getTime())
      .slice(0, 6);
  }

  get payslipStatusMessage(): string {
    if (!this.payslipChecked) return 'Checking payslip availability…';
    if (this.payslipHasData) return 'Your salary slip for this month is ready to view.';
    return 'Salary slip is not generated yet for this month.';
  }

  get insightsTotalDays(): string {
    const v = this.attendanceSummary?.['workingDays'] ?? this.monthAttStats.total;
    return v != null && String(v) !== '' ? String(v) : '—';
  }

  /** Rotates by calendar day. */
  get dailyQuote(): { text: string; author: string } {
    const day = epDashDayOfYear();
    return EP_DASH_QUOTES[day % EP_DASH_QUOTES.length];
  }

  get dailyMotivation(): string {
    const day = epDashDayOfYear();
    return EP_DASH_MOTIVATIONS[(day * 3 + 5) % EP_DASH_MOTIVATIONS.length];
  }

  get dailyTip(): string {
    const day = epDashDayOfYear();
    return EP_DASH_TIPS[(day * 7 + 13) % EP_DASH_TIPS.length];
  }

  /** Master attendance settings + payroll preview from API. */
  get latePolicyVisible(): boolean {
    const p = this.latePayrollPreview;
    return p != null && p['hasSettings'] === true;
  }

  get latePolicyAlertClass(): string {
    const level = String(this.latePayrollPreview?.['alertLevel'] ?? 'none');
    if (level === 'danger') return 'ep-dash-late-policy ep-dash-late-policy--danger';
    if (level === 'warning') return 'ep-dash-late-policy ep-dash-late-policy--warning';
    if (level === 'info') return 'ep-dash-late-policy ep-dash-late-policy--info';
    return 'ep-dash-late-policy ep-dash-late-policy--neutral';
  }

  latePolicyCounts(): Record<string, number> {
    const c = this.latePayrollPreview?.['counts'] as Record<string, number> | undefined;
    return c && typeof c === 'object' ? c : {};
  }

  latePolicySettings(): Record<string, number> {
    const s = this.latePayrollPreview?.['settings'] as Record<string, number> | undefined;
    return s && typeof s === 'object' ? s : {};
  }

  latePolicyDetailLines(): string[] {
    const lines = this.latePayrollPreview?.['detailLines'];
    return Array.isArray(lines) ? (lines as string[]) : [];
  }

  leaveApplicantLabel(row: unknown): string {
    const n = (row as Record<string, unknown>)['employeeName'];
    if (n != null && String(n).trim()) return String(n).trim();
    return this.displayName;
  }

  leaveApplicantInitials(row: unknown): string {
    const name = this.leaveApplicantLabel(row);
    if (!name.trim()) return '?';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  /** Applicant line for team upcoming rows (API may omit employeeName). */
  upcomingTeamApplicantLabel(row: Record<string, unknown>): string {
    const n = row['employeeName'];
    if (n != null && String(n).trim()) return String(n).trim();
    const id = row['employeeId'];
    if (id != null && String(id) !== '') return `Employee ${String(id)}`;
    return 'Team member';
  }

  upcomingTeamApplicantInitials(row: Record<string, unknown>): string {
    const name = this.upcomingTeamApplicantLabel(row);
    if (!name.trim() || name.startsWith('Employee ')) return 'TM';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  upcomingLeaveTypeLabel(row: Record<string, unknown>): string {
    const t = row['leaveType'] ?? row['leaveName'];
    return t != null && String(t).trim() ? String(t).trim() : 'Leave';
  }

  trackBalanceRow(index: number, row: Record<string, unknown>): string {
    const code = row['code'];
    const name = row['name'];
    if (code != null && String(code) !== '') return String(code);
    if (name != null && String(name) !== '') return String(name);
    return `bal-${index}`;
  }

  leaveBalanceName(row: Record<string, unknown>): string {
    const n = row['name'];
    return n != null && String(n).trim() ? String(n).trim() : 'Leave';
  }

  leaveBalanceAvailable(row: Record<string, unknown>): number {
    const v = row['available_leave'];
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  leaveBalanceTotal(row: Record<string, unknown>): number {
    const v = row['total_leave'];
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** Remaining share of quota (for progress bar). */
  leaveBalanceBarPct(row: Record<string, unknown>): number {
    const total = this.leaveBalanceTotal(row);
    const avail = this.leaveBalanceAvailable(row);
    if (total <= 0) {
      return avail > 0 ? 100 : 0;
    }
    return Math.min(100, Math.max(0, (avail / total) * 100));
  }

  /**
   * Restricted holiday / restricted leave: unused balance expires each calendar year (policy).
   * Matches naming patterns used in payroll (name contains "restricted", or code RH*).
   */
  leaveBalanceIsRestrictedCategory(row: Record<string, unknown>): boolean {
    const name = String(row['name'] ?? '').toLowerCase();
    const code = String(row['code'] ?? '').toLowerCase().trim();
    if (name.includes('restricted')) return true;
    if (code === 'rh' || code.startsWith('rh')) return true;
    return false;
  }

  /** Pill class for leave workflow status (matches employee leave page). */
  leaveStatusPillClass(status: unknown): string {
    const raw = String(status ?? '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '_');
    if (raw === 'approved') return 'ep-dash-status ep-dash-status--ok';
    if (raw === 'pending' || raw === 'recommended') return 'ep-dash-status ep-dash-status--warn';
    if (raw === 'rejected' || raw === 'self_declined') return 'ep-dash-status ep-dash-status--bad';
    if (raw === 'cancelled' || raw === 'canceled') return 'ep-dash-status ep-dash-status--muted';
    return 'ep-dash-status ep-dash-status--neutral';
  }

  trackLeaveRow(index: number, row: unknown): string {
    const r = row as Record<string, unknown>;
    const id = r['id'];
    if (id != null && String(id) !== '') return String(id);
    const k = [r['employeeId'], r['fromDate'], r['toDate'], r['appliedOn']].join('-');
    if (k !== '---') return k;
    return `dash-leave-${index}`;
  }

  get todayLong(): string {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  get leavesTableRows(): unknown[] {
    return this.leavesAll.slice(0, 10);
  }

  private leaveStatus(row: unknown): string {
    return String((row as Record<string, unknown>)['status'] ?? '').toLowerCase();
  }

  get leavePendingCount(): number {
    return this.leavesAll.filter((r) => {
      const s = this.leaveStatus(r);
      return s === 'pending' || s === 'recommended';
    }).length;
  }

  get leaveApprovedCount(): number {
    return this.leavesAll.filter((r) => this.leaveStatus(r) === 'approved').length;
  }

  get leaveRejectedCount(): number {
    return this.leavesAll.filter((r) => {
      const s = this.leaveStatus(r);
      return s === 'rejected' || s === 'self_declined';
    }).length;
  }

  get leaveDaysApprovedThisMonth(): number {
    return this.leavesAll
      .filter((r) => this.leaveStatus(r) === 'approved')
      .reduce<number>((sum, r) => sum + Number((r as Record<string, unknown>)['days'] ?? 0), 0);
  }

  get nextHolidaySummary(): { name: string; date: string } | null {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const upcoming = [...this.holidaysRaw]
      .filter((h) => {
        const d = new Date(String(h['date']));
        return !Number.isNaN(+d) && d >= start;
      })
      .sort((a, b) => new Date(String(a['date'])).getTime() - new Date(String(b['date'])).getTime());
    const h = upcoming[0];
    if (!h) return null;
    return { name: String(h['holiday_name'] ?? '—'), date: String(h['date'] ?? '') };
  }

  /** Short line for the holiday KPI “Heads-up” panel. */
  get nextHolidayHeadsUp(): string {
    const nh = this.nextHolidaySummary;
    if (!nh?.name || nh.name === '—') {
      return 'Check the holiday list and plan leave around busy periods.';
    }
    return `Plan time off around ${nh.name} when it fits your workload.`;
  }

  profileLine(key: string): string {
    const v = this.profile?.[key];
    if (v == null || v === '') return '—';
    const s = String(v).trim();
    if (!s || s === 'undefined' || /^undefined(\s+undefined)?$/i.test(s)) return '—';
    return s;
  }

  /** Designation from API, else role label (Manager / Director). */
  get displayDesignation(): string {
    const fromApi = this.profileLine('designation');
    if (fromApi !== '—') return fromApi;
    const named = this.profileLine('designation_name');
    if (named !== '—') return named;
    const role = this.profileLine('role');
    if (role === '—') return '—';
    const map: Record<string, string> = {
      manager: 'Manager',
      director: 'Director',
      teamleader: 'Team Lead',
      team_leader: 'Team Lead',
      project_manager: 'Project Manager',
      employee: 'Employee',
      hr: 'HR',
    };
    const key = role.toLowerCase();
    return map[key] || role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  holidayTypeLabel(h: Record<string, unknown>): string {
    return String(h['holiday_type_name'] ?? '').trim() || 'Unspecified';
  }

  get uniqueHolidayTypes(): string[] {
    const set = new Set<string>();
    for (const h of this.holidaysRaw) {
      set.add(this.holidayTypeLabel(h));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  /** Nearest dates first; cap length for the small dashboard card */
  get filteredDashboardHolidays(): Record<string, unknown>[] {
    const rows = [...this.holidaysRaw].sort(
      (a, b) => new Date(String(a['date'])).getTime() - new Date(String(b['date'])).getTime(),
    );
    const filtered =
      this.holidayTypeFilter === null
        ? rows
        : rows.filter((h) => this.holidayTypeLabel(h) === this.holidayTypeFilter);
    return filtered.slice(0, 12);
  }

  selectHolidayFilter(type: string | null): void {
    this.holidayTypeFilter = type;
  }

  holidayBadgeClass(type: string): string {
    const t = type.toLowerCase();
    if (t.includes('gazetted')) {
      return 'ep-dash-holiday-badge ep-dash-holiday-badge--gazetted';
    }
    if (t.includes('restricted')) {
      return 'ep-dash-holiday-badge ep-dash-holiday-badge--restricted';
    }
    if (t.includes('public')) {
      return 'ep-dash-holiday-badge ep-dash-holiday-badge--public';
    }
    if (t.includes('optional')) {
      return 'ep-dash-holiday-badge ep-dash-holiday-badge--optional';
    }
    if (t.includes('regional')) {
      return 'ep-dash-holiday-badge ep-dash-holiday-badge--regional';
    }
    return 'ep-dash-holiday-badge ep-dash-holiday-badge--default';
  }

   refresh(): void {
    this.loading = true;
    this.chartsLoading = true;
    this.profileLoading = true;
    this.payslipChecked = false;

    this.api.getEmpDetails().subscribe({
      next: (data) => {
        this.profile = data as Record<string, unknown>;
        this.photoFailed = false;
        this.profileLoading = false;
      },
      error: () => {
        this.profile = null;
        this.profileLoading = false;
      },
    });

    this.leaveBalancesLoading = true;
    this.api.getLeaveBalanceList().subscribe({
      next: (rows) => {
        this.leaveBalances = rows;
        this.leaveBalancesLoading = false;
      },
      error: () => {
        this.leaveBalances = [];
        this.leaveBalancesLoading = false;
      },
    });

    this.api.getDailyAttendance().subscribe({
      next: (d) => {
        this.daily = d as Record<string, unknown>;
        this.loading = false;
      },
      error: (err: Error) => {
        this.loading = false;
        this.notyf.error(err.message || 'Could not load attendance.');
      },
    });

    const t = new Date();
    const month:any = t.getMonth() + 1;
    const year:any = t.getFullYear();

    this.api.getAppliedLeaves(month, year).subscribe({
      next: (res) => {
        const data = res['data'];
        let rows = res['status'] === true && Array.isArray(data) ? data : [];
        // manager/director see all team leaves; others see only own
        if (this.myEmployeeId && !this.showManagerActions) {
          rows = rows.filter(
            (r) => String((r as Record<string, unknown>)['employeeId']) === this.myEmployeeId,
          );
        }
        this.leavesAll = rows;
      },
      error: () => {
        this.leavesAll = [];
      },
    });

    this.upcomingLeavesLoading = true;
    this.api.getUpcomingLeaves(this.yesterdayIsoLocal()).subscribe({
      next: (rows) => {
        const filtered = rows.filter((r) => !this.isUpcomingLeaveExcluded(r));
        const sorted = [...filtered].sort((a, b) => {
          const ta = new Date(String(a['fromDate'])).getTime();
          const tb = new Date(String(b['fromDate'])).getTime();
          return ta - tb;
        });
        const my: Record<string, unknown>[] = [];
        const team: Record<string, unknown>[] = [];
        for (const r of sorted) {
          const eid = String(r['employeeId'] ?? '');
          if (!this.myEmployeeId) {
            my.push(r);
            continue;
          }
          if (eid === this.myEmployeeId) {
            my.push(r);
          } else {
            team.push(r);
          }
        }
        this.upcomingMyLeaves = my.slice(0, 8);
        this.upcomingTeamLeaves = team.slice(0, 8);
        this.upcomingLeavesLoading = false;
      },
      error: () => {
        this.upcomingMyLeaves = [];
        this.upcomingTeamLeaves = [];
        this.upcomingLeavesLoading = false;
      },
    });

    this.api.getBillDetails(month, year).subscribe({
      next: (res) => {
        this.payslipChecked = true;
        const ok = res.status === true;
        const raw = res.data;
        let has = false;
        if (ok && raw != null) {
          if (Array.isArray(raw)) has = raw.length > 0;
          else if (typeof raw === 'object') has = Object.keys(raw as object).length > 0;
          else has = true;
        }
        this.payslipHasData = has;
      },
      error: () => {
        this.payslipChecked = true;
        this.payslipHasData = false;
      },
    });

    this.api.getHolidays().subscribe({
      next: (list) => {
        this.holidaysRaw = Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
        this.holidayTypeFilter = null;
      },
      error: () => {
        this.holidaysRaw = [];
      },
    });

    this.api.getMonthlyAttendance(month, year).subscribe({
      next: (raw: unknown) => {
        const r = raw as {
          AttendanceList?: { data?: Record<string, unknown>[] }[];
          summary?: Record<string, unknown>;
          latePayrollPreview?: Record<string, unknown> | null;
        };
        const rows = (r?.AttendanceList?.[0]?.data || []) as Record<string, unknown>[];
        this.monthAttendanceRows = rows;
        this.attendanceSummary = r?.summary ?? null;
        this.latePayrollPreview = r?.latePayrollPreview ?? null;
        this.buildCharts(rows);
        this.chartsLoading = false;
      },
      error: () => {
        this.monthAttendanceRows = [];
        this.attendanceSummary = null;
        this.latePayrollPreview = null;
        this.donutOptions = {};
        this.hoursChartOptions = {};
        this.chartsLoading = false;
      },
    });
  }

  statusCategory(status: string): string {
    const s = (status || '').toLowerCase();
    if (s.includes('week off')) return 'weekOff';
    if (s.includes('gazetted') || s.includes('holiday')) return 'holiday';
    if (
      s.includes('leave - first half') ||
      s.includes('leave - second half') ||
      s.includes('leave - full day') ||
      s.includes('on leave') ||
      s.startsWith('leave') ||
      s.includes('first half') ||
      s.includes('second half')
    ) {
      return 'leave';
    }
    if (s.includes('absent')) return 'absent';
    if (s.includes('half day')) return 'halfDay';
    if (s.includes('late')) return 'late';
    if (s.includes('on time') || s === 'present') return 'onTime';
    return 'other';
  }

  private calendarCategoryFromStatus(status: string): string {
    const cat = this.statusCategory(status);
    if (cat === 'onTime' || cat === 'halfDay') return 'present';
    if (cat === 'holiday') return 'weekOff';
    return cat;
  }

  private rowDateIso(row: Record<string, unknown>): string | null {
    const raw = row['date'];
    if (raw == null) return null;
    const s = String(raw);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private parseDayHours(row: Record<string, unknown>): number | null {
    const wh = Number(row['workedHours']);
    if (Number.isFinite(wh) && wh > 0) return Math.round(wh * 100) / 100;
    const checkIn = row['checkIn'];
    const checkOut = row['checkOut'];
    if (checkIn == null || checkOut == null || checkIn === '' || checkOut === '') return null;
    const ci = String(checkIn).trim();
    const co = String(checkOut).trim();
    if (!ci || !co) return null;
    const parse = (t: string) => {
      const p = t.split(':').map((x) => Number(x));
      if (p.length < 2 || p.some((n) => Number.isNaN(n))) return null;
      return p[0] * 60 + p[1];
    };
    const start = parse(ci);
    const end = parse(co);
    if (start == null || end == null) return null;
    let endM = end;
    if (endM < start) endM += 24 * 60;
    const hours = (endM - start) / 60;
    return Math.round(hours * 10) / 10;
  }

  private hoursLabelShort(hours: number): string {
    if (!hours || hours <= 0) return '';
    const totalMin = Math.round(hours * 60);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    return `${hh}h ${String(mm).padStart(2, '0')}m`;
  }

  private buildCharts(rows: Record<string, unknown>[]): void {
    const stats = this.monthAttStats;
    const donutLabels = ['Present', 'Absent', 'Late', 'Leave', 'Weekly Off'];
    const donutSeries = [stats.onTime, stats.absent, stats.late, stats.leave, stats.weekOff];
    const donutColors = ['#22c55e', '#ef4444', '#f59e0b', '#a855f7', this.isDark ? '#cbd5e1' : '#c7ced9'];
    const axisColor = this.isDark ? '#94a3b8' : '#64748b';
    const gridColor = this.isDark ? 'rgba(148, 163, 184, 0.16)' : '#e2e8f0';

    if (stats.total === 0 && rows.length === 0) {
      this.donutOptions = {};
    } else {
      this.donutOptions = {
        series: donutSeries,
        chart: {
          type: 'donut',
          height: 170,
          width: '100%',
          fontFamily: 'inherit',
          toolbar: { show: false },
          parentHeightOffset: 0,
        },
        labels: donutLabels,
        colors: donutColors,
        dataLabels: { enabled: false },
        legend: { show: false },
        plotOptions: {
          pie: {
            donut: {
              size: '62%',
              labels: { show: false },
            },
          },
        },
        responsive: [
          {
            breakpoint: 768,
            options: { chart: { height: 170 } },
          },
        ],
      };
    }

    const withHours = [...rows]
      .map((r) => {
        const wh = Number(r['workedHours']);
        const hours =
          Number.isFinite(wh) && wh > 0 ? Math.round(wh * 100) / 100 : this.parseDayHours(r) ?? 0;
        return { row: r, hours };
      })
      .filter((x) => x.hours > 0)
      .sort(
        (a, b) =>
          new Date(String(a.row['date'])).getTime() - new Date(String(b.row['date'])).getTime(),
      );

    const categories = withHours.map((x) => {
      const d = new Date(String(x.row['date']));
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    });
    const hoursData = withHours.map((x) => x.hours);
    const fewBars = withHours.length <= 8;

    if (withHours.length === 0) {
      this.hoursChartOptions = {};
    } else {
      this.hoursChartOptions = {
        series: [{ name: 'Working hours', data: hoursData }],
        chart: {
          type: 'bar',
          height: 215,
          foreColor: axisColor,
          fontFamily: 'inherit',
          toolbar: { show: false },
          zoom: { enabled: false },
          parentHeightOffset: 0,
        },
        plotOptions: {
          bar: {
            borderRadius: 4,
            borderRadiusApplication: 'end',
            columnWidth: fewBars ? '38%' : '55%',
            dataLabels: {
              position: 'top',
            },
          },
        },
        dataLabels: {
          enabled: true,
          formatter: (val: string | number | number[]) => {
            const n = typeof val === 'number' ? val : Number(val);
            if (!n || n <= 0) return '';
            return this.hoursLabelShort(n);
          },
          offsetY: -6,
          style: {
            fontSize: fewBars ? '11px' : '9px',
            fontWeight: 700,
            colors: [this.isDark ? '#e2e8f0' : '#0f2942'],
          },
          background: {
            enabled: false,
          },
        },
        xaxis: {
          categories,
          labels: {
            rotate: withHours.length > 6 ? -40 : 0,
            rotateAlways: withHours.length > 6,
            hideOverlappingLabels: true,
            style: { colors: axisColor, fontSize: '11px' },
          },
          axisBorder: { show: false },
          axisTicks: { show: false },
        },
        yaxis: {
          min: 0,
          max: 12,
          tickAmount: 6,
          labels: {
            style: { colors: axisColor, fontSize: '11px' },
            formatter: (v: number) => `${v} h`,
          },
        },
        colors: [this.isDark ? '#22d3ee' : '#3b82f6'],
        fill: {
          type: 'gradient',
          gradient: {
            shade: this.isDark ? 'dark' : 'light',
            type: 'vertical',
            shadeIntensity: 0.3,
            gradientToColors: [this.isDark ? '#0891b2' : '#2563eb'],
            opacityFrom: 1,
            opacityTo: 1,
            stops: [0, 100],
          },
        },
        grid: {
          borderColor: gridColor,
          strokeDashArray: 4,
          padding: { top: 28, left: 4, right: 8, bottom: 0 },
        },
        tooltip: {
          theme: this.isDark ? 'dark' : 'light',
          y: {
            formatter: (val: number) => {
              if (!val) return '0 hr';
              const totalMin = Math.round(val * 60);
              return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
            },
          },
        },
      };
    }
  }

  canCheckIn(): boolean {
    if (!this.daily) return false;
    const ci = this.daily['check_in_time'];
    return ci == null || ci === '' || ci === 0;
  }

  canCheckOut(): boolean {
    if (!this.daily) return false;
    const ci = this.daily['check_in_time'];
    const co = this.daily['check_out_time'];
    return !!ci && (co == null || co === '' || co === 0);
  }

  /** Yesterday local YYYY-MM-DD so API `fromDate > date` includes leaves starting today. */
  private yesterdayIsoLocal(): string {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private isUpcomingLeaveExcluded(row: Record<string, unknown>): boolean {
    const s = String(row['status'] ?? '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '_');
    return (
      s === 'rejected' ||
      s === 'self_declined' ||
      s === 'cancelled' ||
      s === 'canceled'
    );
  }

  openLatePolicyModal(): void {
    const el = document.getElementById('latePolicyModal');
    if (el) (window as any).bootstrap.Modal.getOrCreateInstance(el).show();
  }

  closeLatePolicyModal(): void {
    const el = document.getElementById('latePolicyModal');
    if (el) (window as any).bootstrap.Modal.getInstance(el)?.hide();
  }

  /** Open face + location punch dialog (null = closed). */
  punchMode: 'in' | 'out' | null = null;

  openFacePunch(mode: 'in' | 'out'): void {
    this.punchMode = mode;
  }

  onFacePunchDone(mode: 'in' | 'out'): void {
    this.punchMode = null;
    this.notyf.success(mode === 'in' ? 'Checked in successfully.' : 'Checked out successfully.');
    this.refresh();
  }

  async mark(): Promise<void> {
    this.marking = true;
    // Branches with a range check the distance; without location the server decides
    // (branches with no range accept it, like before)
    let coords: { latitude: number; longitude: number } | null = null;
    try {
      coords = await this.location.getCurrentLocation();
    } catch {
      coords = null;
    }
    this.api.markAttendance(coords?.latitude, coords?.longitude).subscribe({
      next: () => {
        this.marking = false;
        this.notyf.success('Attendance updated.');
        this.refresh();
      },
      error: (err: any) => {
        this.marking = false;
        // HTTP errors (e.g. 403 out of range) carry the server message in err.error
        this.notyf.error(err?.error?.message || err?.message || 'Could not mark attendance.');
      },
    });
  }

  formatText(text: string): SafeHtml {
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const withBold = escaped
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
    return this.sanitizer.bypassSecurityTrustHtml(withBold);
  }

}
