import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Trophy,
  Award,
  Stethoscope,
  Cpu,
  GraduationCap,
  Building2,
  BookOpen,
  ArrowRight,
  Calendar,
} from 'lucide-react';

interface TopperProfile {
  rank: 1 | 2 | 3;
  name: string;
  score: string;
  stateOrZone: string;
  college: string;
  branch: string;
  photoUrl: string;
  cutoffLink: string;
}

const ENGINEERING_TOPPERS: Record<'2026' | '2025', TopperProfile[]> = {
  '2026': [
    {
      rank: 1,
      name: 'Shubham Kumar',
      score: '330 / 360 Marks',
      stateOrZone: 'IIT Delhi Zone',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2026_air1.jpg',
      cutoffLink: '/josaa',
    },
    {
      rank: 2,
      name: 'Kabeer Chhillar',
      score: '329 / 360 Marks',
      stateOrZone: 'IIT Delhi Zone (Haryana)',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2026_air2.jpg',
      cutoffLink: '/josaa',
    },
    {
      rank: 3,
      name: 'Jatin Chahar',
      score: '319 / 360 Marks',
      stateOrZone: 'IIT Delhi Zone (Rajasthan)',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2026_air3.jpg',
      cutoffLink: '/josaa',
    },
  ],
  '2025': [
    {
      rank: 1,
      name: 'Rajit Gupta',
      score: '332 / 360 Marks',
      stateOrZone: 'IIT Delhi Zone',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2025_air1.jpg',
      cutoffLink: '/josaa',
    },
    {
      rank: 2,
      name: 'Saksham Jindal',
      score: '332 / 360 Marks',
      stateOrZone: 'IIT Delhi Zone',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2025_air2.jpg',
      cutoffLink: '/josaa',
    },
    {
      rank: 3,
      name: 'Majid Mujahid Husain',
      score: '330 / 360 Marks',
      stateOrZone: 'IIT Bombay Zone',
      college: 'IIT Bombay',
      branch: 'B.Tech Computer Science and Engineering (CSE)',
      photoUrl: '/toppers/jee_2025_air3.jpg',
      cutoffLink: '/josaa',
    },
  ],
};

const MHT_CET_TOPPERS: Record<'2026' | '2025', TopperProfile[]> = {
  '2026': [
    {
      rank: 1,
      name: 'Aaryan Shailendra Kunjeer',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'COEP Technological University, Pune',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2026_1.jpg',
      cutoffLink: '/search?panel=state',
    },
    {
      rank: 2,
      name: 'Adarsh Raj',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'VJTI Mumbai',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2026_2.jpg',
      cutoffLink: '/search?panel=state',
    },
    {
      rank: 3,
      name: 'Agasthya Pachory',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'COEP Technological University, Pune',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2026_3.jpg',
      cutoffLink: '/search?panel=state',
    },
  ],
  '2025': [
    {
      rank: 1,
      name: 'Meer Vipul Bhuva',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'VJTI Mumbai',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2025_1.jpg',
      cutoffLink: '/search?panel=state',
    },
    {
      rank: 2,
      name: 'Siddhant Dheeraj Patankar',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'COEP Technological University, Pune',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2025_2.jpg',
      cutoffLink: '/search?panel=state',
    },
    {
      rank: 3,
      name: 'Pagar Anuj Shivprasad',
      score: '100.00 %ile (PCM)',
      stateOrZone: 'Maharashtra State',
      college: 'COEP Technological University, Pune',
      branch: 'B.Tech Computer Engineering',
      photoUrl: '/toppers/mhtcet_2025_3.jpg',
      cutoffLink: '/search?panel=state',
    },
  ],
};

const MEDICAL_TOPPERS: Record<'2026' | '2025', TopperProfile[]> = {
  '2026': [
    {
      rank: 1,
      name: 'Aryan Gupta',
      score: '715 / 720 Marks',
      stateOrZone: 'Punjab',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2026_air1.jpg',
      cutoffLink: '/medical?counselling=central',
    },
    {
      rank: 2,
      name: 'Panshul Bansal',
      score: '715 / 720 Marks',
      stateOrZone: 'Haryana',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2026_air2.jpg',
      cutoffLink: '/medical?counselling=central',
    },
    {
      rank: 3,
      name: 'Uplakshya Goyal',
      score: '711 / 720 Marks',
      stateOrZone: 'Rajasthan',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2026_air3.jpg',
      cutoffLink: '/medical?counselling=central',
    },
  ],
  '2025': [
    {
      rank: 1,
      name: 'Mahesh Kumar',
      score: '720 / 720 Marks',
      stateOrZone: 'Rajasthan',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2025_air1.jpg',
      cutoffLink: '/medical?counselling=central',
    },
    {
      rank: 2,
      name: 'Utkarsh Awadhiya',
      score: '99.9999095 %ile',
      stateOrZone: 'Madhya Pradesh',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2025_air2.jpg',
      cutoffLink: '/medical?counselling=central',
    },
    {
      rank: 3,
      name: 'Krishang Joshi',
      score: '99.9998189 %ile',
      stateOrZone: 'Maharashtra',
      college: 'AIIMS, New Delhi',
      branch: 'MBBS (Bachelor of Medicine & Surgery)',
      photoUrl: '/toppers/neet_2025_air3.jpg',
      cutoffLink: '/medical?counselling=central',
    },
  ],
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const RANK_STYLES: Record<
  1 | 2 | 3,
  {
    badgeBg: string;
    ringClass: string;
    avatarGradient: string;
    label: string;
  }
> = {
  1: {
    badgeBg: 'bg-amber-100 text-amber-900 border-amber-300',
    ringClass: 'ring-2 ring-amber-400/70',
    avatarGradient: 'from-amber-400 via-yellow-500 to-amber-600',
    label: 'AIR 1',
  },
  2: {
    badgeBg: 'bg-slate-100 text-slate-800 border-slate-300',
    ringClass: 'ring-2 ring-slate-300',
    avatarGradient: 'from-slate-400 via-slate-500 to-slate-600',
    label: 'AIR 2',
  },
  3: {
    badgeBg: 'bg-orange-100 text-orange-900 border-orange-300',
    ringClass: 'ring-2 ring-orange-300',
    avatarGradient: 'from-orange-400 via-amber-600 to-orange-700',
    label: 'AIR 3',
  },
};

const TopperPhoto: React.FC<{
  name: string;
  photoUrl: string;
  rank: 1 | 2 | 3;
}> = ({ name, photoUrl, rank }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const rankStyle = RANK_STYLES[rank];

  if (imgFailed) {
    return (
      <div
        className={`w-20 h-20 rounded-2xl bg-gradient-to-br ${rankStyle.avatarGradient} ${rankStyle.ringClass} flex items-center justify-center text-white font-extrabold text-2xl shadow-md shrink-0 select-none`}
        title={name}
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <img
      src={photoUrl}
      alt={name}
      onError={() => setImgFailed(true)}
      className={`w-20 h-20 rounded-2xl object-cover ${rankStyle.ringClass} shadow-md shrink-0 bg-slate-100`}
    />
  );
};

const TopperCard: React.FC<{
  topper: TopperProfile;
  stream: 'engineering' | 'medical';
}> = ({ topper, stream }) => {
  const rankStyle = RANK_STYLES[topper.rank];
  const isEng = stream === 'engineering';

  return (
    <div
      className={`bg-white rounded-2xl border ${
        isEng ? 'border-indigo-200/80 hover:border-indigo-400' : 'border-emerald-200/80 hover:border-emerald-400'
      } p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4`}
    >
      <div className="space-y-4">
        {/* Top Row: Rank Badge & Score */}
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${rankStyle.badgeBg}`}
          >
            <Trophy className="w-3.5 h-3.5" />
            {rankStyle.label}
          </span>
          <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
            {topper.score}
          </span>
        </div>

        {/* Profile Row: Photo + Name + Zone/State */}
        <div className="flex items-center gap-4">
          <TopperPhoto
            name={topper.name}
            photoUrl={topper.photoUrl}
            rank={topper.rank}
          />
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold text-slate-900 truncate">
              {topper.name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{topper.stateOrZone}</p>
          </div>
        </div>

        {/* Selected College & Branch */}
        <div
          className={`rounded-xl p-3.5 space-y-2.5 border ${
            isEng ? 'bg-indigo-50/50 border-indigo-100' : 'bg-emerald-50/50 border-emerald-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Building2
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                isEng ? 'text-indigo-600' : 'text-emerald-600'
              }`}
            />
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Selected College
              </span>
              <span className="text-sm font-bold text-slate-900">
                {topper.college}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200/60">
            <BookOpen
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                isEng ? 'text-indigo-600' : 'text-emerald-600'
              }`}
            />
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                {isEng ? 'Selected Branch' : 'Selected Course'}
              </span>
              <span className="text-xs font-semibold text-slate-800">
                {topper.branch}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ToppersChoicesPage: React.FC = () => {
  const [selectedYear, setSelectedYear] = useState<'2026' | '2025'>('2026');
  const [activeStream, setActiveStream] = useState<'all' | 'engineering' | 'medical'>('all');

  const jeeToppers = ENGINEERING_TOPPERS[selectedYear];
  const mhtCetToppers = MHT_CET_TOPPERS[selectedYear];
  const neetToppers = MEDICAL_TOPPERS[selectedYear];

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 p-6 lg:p-8 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-semibold uppercase tracking-wider">
              <Trophy className="w-3.5 h-3.5 text-amber-300" />
              Top Rankers &amp; 100 Percentilers
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-3">
              <GraduationCap className="w-8 h-8 text-amber-400 shrink-0" />
              Toppers Choices
            </h1>
            <p className="text-slate-300 text-sm max-w-2xl">
              Explore the top 3 candidates in JEE Advanced &amp; MHT-CET (Engineering) and NEET-UG (Medical) along with their chosen colleges and branches.
            </p>
          </div>

          {/* Year & Stream Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Year Selector */}
            <div className="flex items-center gap-1.5 bg-slate-950/70 border border-slate-700/80 p-1 rounded-xl">
              <span className="text-[11px] font-semibold text-slate-400 px-2 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Year:
              </span>
              {(['2026', '2025'] as const).map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    selectedYear === yr
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>

            {/* Stream Filter */}
            <div className="flex items-center gap-1 bg-slate-950/70 border border-slate-700/80 p-1 rounded-xl">
              {(
                [
                  { key: 'all', label: 'Both' },
                  { key: 'engineering', label: 'Engineering' },
                  { key: 'medical', label: 'Medical' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveStream(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeStream === tab.key
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Side-by-Side Split: Engineering (Left) & Medical (Right) */}
      <div
        className={`grid gap-6 items-start ${
          activeStream === 'all' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* Left Section: Engineering (JEE Advanced) */}
        {(activeStream === 'all' || activeStream === 'engineering') && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-indigo-200/80 rounded-xl px-5 py-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Engineering — JEE Advanced {selectedYear}
                    </h2>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Top 3 AIR
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Premier IIT &amp; branch selections by the top 3 national engineering rankers
                  </p>
                </div>
              </div>

              <Link
                to="/josaa"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-800 shrink-0"
              >
                <Award className="w-4 h-4" />
                <span>All JoSAA Cutoffs</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div
              className={`grid gap-4 ${
                activeStream === 'all' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {jeeToppers.map((topper) => (
                <TopperCard
                  key={`jee-${selectedYear}-${topper.rank}`}
                  topper={topper}
                  stream="engineering"
                />
              ))}
            </div>

            {/* MHT-CET Engineering (PCM) Sub-section */}
            <div className="pt-2 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-indigo-200/80 rounded-xl px-5 py-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Cpu className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Engineering — MHT-CET {selectedYear} (PCM)
                      </h2>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        100 %ile
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Top Maharashtra state engineering choices by MHT-CET 100 percentile rankers
                    </p>
                  </div>
                </div>

                <Link
                  to="/search?panel=state"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-800 shrink-0"
                >
                  <Award className="w-4 h-4" />
                  <span>All MHT-CET Cutoffs</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div
                className={`grid gap-4 ${
                  activeStream === 'all' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
                }`}
              >
                {mhtCetToppers.map((topper) => (
                  <TopperCard
                    key={`mhtcet-${selectedYear}-${topper.rank}`}
                    topper={topper}
                    stream="engineering"
                  />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Right Section: Medical (NEET-UG) */}
        {(activeStream === 'all' || activeStream === 'medical') && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-emerald-200/80 rounded-xl px-5 py-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Medical — NEET-UG {selectedYear}
                    </h2>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Top 3 AIR
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Premier medical institute &amp; course selections by the top 3 national NEET rankers
                  </p>
                </div>
              </div>

              <Link
                to="/medical?counselling=central"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 shrink-0"
              >
                <Stethoscope className="w-4 h-4" />
                <span>All NEET Cutoffs</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div
              className={`grid gap-4 ${
                activeStream === 'all' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {neetToppers.map((topper) => (
                <TopperCard
                  key={`neet-${selectedYear}-${topper.rank}`}
                  topper={topper}
                  stream="medical"
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default ToppersChoicesPage;
