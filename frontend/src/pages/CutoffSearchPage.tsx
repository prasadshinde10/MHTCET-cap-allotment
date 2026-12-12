import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getCutoffs, Cutoff } from '../api/cutoffs';
import { getFilterOptions } from '../api/analysis';
import { 
  Search, RotateCcw, Building2, BookOpen, MapPin, 
  Sparkles, Download, LayoutGrid, Table as TableIcon,
  HelpCircle, AlertCircle, ArrowUpDown, Award, Building
} from 'lucide-react';
import SearchableSelect, { SearchableOption } from '../components/ui/SearchableSelect';
import Select from '../components/ui/Select';
import Button from '../components/ui/Button';
import FilterChips, { ActiveFilter } from '../components/ui/FilterChips';
import Badge from '../components/ui/Badge';
import SectionSummaryCards from '../components/SectionSummaryCards';
import Spinner from '../components/ui/Spinner';
import { saveSearchHistory, SearchHistoryFilters } from '../utils/searchHistory';
import toast from 'react-hot-toast';

// Grouped cutoff row across rounds 1 to 4
interface GroupedCutoffRow {
  key: string;
  collegeCode: string;
  collegeName: string;
  district: string;
  collegeType: string;
  courseCode: string;
  courseName: string;
  categoryCode: string;
  seatSection: string;
  gender?: string;
  stage: string;
  rounds: {
    1: { percentile?: number; meritNumber?: number } | null;
    2: { percentile?: number; meritNumber?: number } | null;
    3: { percentile?: number; meritNumber?: number } | null;
    4: { percentile?: number; meritNumber?: number } | null;
  };
}

const CASTE_CATEGORIES = [
  { value: '', label: 'All Categories' },
  { value: 'OPEN', label: 'OPEN (Open / General Merit)' },
  { value: 'OBC', label: 'OBC (Other Backward Class)' },
  { value: 'SC', label: 'SC (Scheduled Caste)' },
  { value: 'ST', label: 'ST (Scheduled Tribe)' },
  { value: 'VJ', label: 'VJ / DT (Vimukta Jati / Denotified Tribe)' },
  { value: 'NT1', label: 'NT-1 / NT-B (Nomadic Tribe 1)' },
  { value: 'NT2', label: 'NT-2 / NT-C (Nomadic Tribe 2)' },
  { value: 'NT3', label: 'NT-3 / NT-D (Nomadic Tribe 3)' },
  { value: 'SEBC', label: 'SEBC (Socially & Educationally Backward Class)' },
];

const RESERVATION_TYPES = [
  { value: '', label: 'General / No Special Reservation' },
  { value: 'TFWS', label: 'TFWS (Tuition Fee Waiver Scheme)' },
  { value: 'EWS', label: 'EWS (Economically Weaker Section)' },
  { value: 'DEF', label: 'Defence Quota (DEF)' },
  { value: 'PWD', label: 'PWD (Persons with Disabilities)' },
  { value: 'ORPHAN', label: 'Orphan Quota' },
  { value: 'MI', label: 'Minority Quota' },
];

const COLLEGE_TYPES = [
  { value: '', label: 'All College Types (Govt & Private)' },
  { value: 'Government', label: 'Government' },
  { value: 'Private', label: 'Private' },
];

const AUTONOMY_STATUSES = [
  { value: '', label: 'All Autonomy Statuses' },
  { value: 'Autonomous', label: 'Autonomous' },
  { value: 'Non-Autonomous', label: 'Non-Autonomous' },
];

const GENDER_OPTIONS = [
  { value: '', label: 'All Types (General & Ladies Cutoffs)' },
  { value: 'general', label: 'General Only (G Seats - Open to All)' },
  { value: 'ladies', label: 'Ladies Only (L Seats - Female Quota)' },
];

const ROUND_OPTIONS = [
  { value: '', label: 'All Rounds (Rounds 1 – 4)' },
  { value: '1', label: 'CAP Round 1' },
  { value: '2', label: 'CAP Round 2' },
  { value: '3', label: 'CAP Round 3' },
  { value: '4', label: 'CAP Round 4' },
];

export const CutoffSearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Active Panel state: STATE (Maharashtra State) vs ALL_INDIA (All India Cutoffs)
  const [activePanel, setActivePanel] = useState<'STATE' | 'ALL_INDIA'>(() => {
    const p = searchParams.get('panel');
    if (p && (p.toLowerCase().includes('ai') || p.toLowerCase().includes('all'))) {
      return 'ALL_INDIA';
    }
    return 'STATE';
  });

  // Form Filter States
  const [selectedColleges, setSelectedColleges] = useState<string[]>(() => {
    const param = searchParams.get('college');
    return param ? param.split(',').map((s) => s.trim()).filter(Boolean) : [];
  });
  const [selectedCourses, setSelectedCourses] = useState<string[]>(() => {
    const param = searchParams.get('course');
    return param ? param.split(',').map((s) => s.trim()).filter(Boolean) : [];
  });
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(() => {
    const param = searchParams.get('status');
    return param ? param.split(',').map((s) => s.trim()).filter(Boolean) : [];
  });
  const [collegeType, setCollegeType] = useState<string>(searchParams.get('collegeType') || '');
  const [autonomyStatus, setAutonomyStatus] = useState<string>(searchParams.get('autonomy') || '');
  const [casteCategory, setCasteCategory] = useState<string>((searchParams.get('category') || '').toUpperCase());
  const [reservationType, setReservationType] = useState<string>(searchParams.get('reservation') || '');
  const [gender, setGender] = useState<string>(searchParams.get('gender') || '');
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>(() => {
    const param = searchParams.get('district');
    return param ? param.split(',').map((s) => s.trim()).filter(Boolean) : [];
  });
  const [capYear, setCapYear] = useState<string>(searchParams.get('year') || '2026');
  const [selectedCapRounds, setSelectedCapRounds] = useState<string[]>(() => {
    const param = searchParams.get('round');
    return param ? param.split(',').map((s) => s.trim()).filter(Boolean) : [];
  });
  const [scoreMode, setScoreMode] = useState<'percentile' | 'rank'>(() => {
    const mode = searchParams.get('scoreMode');
    if (mode === 'rank' || (!mode && searchParams.get('rank'))) return 'rank';
    return 'percentile';
  });
  const [studentPercentile, setStudentPercentile] = useState<string>(() => {
    const mode = searchParams.get('scoreMode');
    if (mode === 'rank' || (!mode && searchParams.get('rank'))) return '';
    return searchParams.get('percentile') || '';
  });
  const [studentRank, setStudentRank] = useState<string>(() => {
    const mode = searchParams.get('scoreMode');
    if (mode === 'percentile' || (!mode && !searchParams.get('rank') && searchParams.get('percentile'))) return '';
    return searchParams.get('rank') || '';
  });
  const [rankTolerance, setRankTolerance] = useState<string>(() => {
    return searchParams.get('rank_tolerance') || '';
  });

  // Check if candidate score (percentile or merit rank) has been entered
  const hasCandidateScore = Boolean(
    (scoreMode === 'percentile' && studentPercentile.trim() !== '') ||
    (scoreMode === 'rank' && studentRank.trim() !== '')
  );

  // UI Control States
  const [hasSearched, setHasSearched] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [tableFilter, setTableFilter] = useState('');
  const [sortBy, setSortBy] = useState<'percentile_desc' | 'percentile_asc' | 'merit_asc' | 'merit_desc' | 'college' | 'course'>('percentile_desc');

  // Synchronize state when URL query parameters change (e.g. from Search History navigation)
  useEffect(() => {
    const collegeParam = searchParams.get('college');
    const courseParam = searchParams.get('course');
    const statusParam = searchParams.get('status');
    const typeParam = searchParams.get('collegeType');
    const autoParam = searchParams.get('autonomy');
    const catParam = searchParams.get('category');
    const resParam = searchParams.get('reservation');
    const genParam = searchParams.get('gender');
    const distParam = searchParams.get('district');
    const yearParam = searchParams.get('year');
    const roundParam = searchParams.get('round');
    const pctParam = searchParams.get('percentile');
    const rankParam = searchParams.get('rank');
    const tolParam = searchParams.get('rank_tolerance');
    const scoreModeParam = searchParams.get('scoreMode');

    const hasAnyParam = Boolean(
      collegeParam || courseParam || statusParam || typeParam || autoParam || catParam || resParam || genParam || distParam || yearParam || roundParam || pctParam || rankParam || tolParam
    );

    if (hasAnyParam) {
      if (collegeParam !== null) {
        setSelectedColleges(collegeParam ? collegeParam.split(',').map((s) => s.trim()).filter(Boolean) : []);
      }
      if (courseParam !== null) {
        setSelectedCourses(courseParam ? courseParam.split(',').map((s) => s.trim()).filter(Boolean) : []);
      }
      if (statusParam !== null) {
        setSelectedStatuses(statusParam ? statusParam.split(',').map((s) => s.trim()).filter(Boolean) : []);
      }
      if (typeParam !== null) setCollegeType(typeParam);
      if (autoParam !== null) setAutonomyStatus(autoParam);
      if (catParam !== null) setCasteCategory(catParam);
      if (resParam !== null) setReservationType(resParam);
      if (genParam !== null) setGender(genParam);
      if (distParam !== null) {
        setSelectedDistricts(distParam ? distParam.split(',').map((s) => s.trim()).filter(Boolean) : []);
      }
      if (yearParam !== null) setCapYear(yearParam);
      if (roundParam !== null) {
        setSelectedCapRounds(roundParam ? roundParam.split(',').map((s) => s.trim()).filter(Boolean) : []);
      }
      if (tolParam !== null) {
        setRankTolerance(tolParam);
      }
      if (rankParam) {
        setStudentRank(rankParam);
        setStudentPercentile('');
        setScoreMode('rank');
      } else if (pctParam) {
        setStudentPercentile(pctParam);
        setStudentRank('');
        setScoreMode('percentile');
      } else if (rankParam === '' || pctParam === '') {
        if (rankParam === '') setStudentRank('');
        if (pctParam === '') setStudentPercentile('');
      }
      if (scoreModeParam === 'rank' || scoreModeParam === 'percentile') {
        setScoreMode(scoreModeParam);
      }
      setHasSearched(true);
    }
  }, [searchParams]);

  // Load dynamic filter options (courses, years, rounds, districts) from API
  const { data: filterOptions, isLoading: isFilterOptionsLoading } = useQuery({
    queryKey: ['filterOptions'],
    queryFn: getFilterOptions,
    staleTime: 300000,
  });

  // Auto-set capYear to the latest year available in database if not set by URL query
  useEffect(() => {
    if (filterOptions?.years?.length && !searchParams.get('year')) {
      setCapYear(filterOptions.years[0].toString());
    }
  }, [filterOptions, searchParams]);

  // College metadata lookup map: code -> details (uses filterOptions which returns ALL colleges)
  const collegeMetaMap = useMemo(() => {
    const map = new Map<string, { type: string; fundingType?: string; status?: string; district?: string; city?: string }>();
    if (filterOptions?.colleges) {
      for (const col of filterOptions.colleges) {
        map.set(col.college_code, {
          type: col.college_type || 'Non-Autonomous',
          fundingType: col.funding_type || undefined,
          status: col.status || col.funding_type || undefined,
          district: col.district || undefined,
          city: col.city || undefined,
        });
      }
    }
    return map;
  }, [filterOptions]);

  // Build searchable college status options dynamically from web-scraped profiles
  const statusOptions: SearchableOption[] = useMemo(() => {
    const list: SearchableOption[] = [{ value: '', label: 'All Statuses / Any' }];
    if (filterOptions?.statuses && filterOptions.statuses.length > 0) {
      filterOptions.statuses.forEach((st) => {
        list.push({
          value: st,
          label: st,
        });
      });
    } else {
      [
        'Un-Aided',
        'Government',
        'Government-Aided',
        'University Department',
        'University Managed',
        'University Managed (Un-Aided)',
        'University',
        'Deemed University',
      ].forEach((st) => {
        list.push({ value: st, label: st });
      });
    }
    return list;
  }, [filterOptions]);

  // Map of code -> college_name for active chips and display
  const collegeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    if (filterOptions?.colleges) {
      filterOptions.colleges.forEach((c) => {
        map.set(c.college_code, c.college_name);
        map.set(c.college_name, c.college_name);
      });
    }
    return map;
  }, [filterOptions]);

  // Build searchable college options
  const collegeOptions: SearchableOption[] = useMemo(() => {
    const list: SearchableOption[] = [{ value: '', label: 'All Colleges / Any' }];
    if (filterOptions?.colleges) {
      filterOptions.colleges.forEach((c) => {
        list.push({
          value: c.college_code,
          label: `${c.college_code} - ${c.college_name}`,
          sublabel: `${c.district || c.city || 'Maharashtra'} • ${c.college_type || 'Non-Autonomous'}`,
        });
      });
    }
    return list;
  }, [filterOptions]);

  // Build searchable course options
  const courseOptions: SearchableOption[] = useMemo(() => {
    const list: SearchableOption[] = [{ value: '', label: 'All Branches / Any' }];
    if (filterOptions?.courses) {
      // De-duplicate by course_name
      const seen = new Set<string>();
      filterOptions.courses.forEach((c) => {
        if (!seen.has(c.course_name)) {
          seen.add(c.course_name);
          list.push({
            value: c.course_name,
            label: c.course_name,
            sublabel: `Code: ${c.course_code}`,
          });
        }
      });
    }
    return list;
  }, [filterOptions]);

  // Build searchable district options with unified historical names
  const districtOptions: SearchableOption[] = useMemo(() => {
    return [
      { value: '', label: 'All Districts' },
      { value: 'Ahmednagar', label: 'Ahmednagar (Ahilyanagar)' },
      { value: 'Akola', label: 'Akola' },
      { value: 'Amravati', label: 'Amravati' },
      { 
        value: 'Chhatrapati Sambhajinagar', 
        label: 'Chhatrapati Sambhajinagar (Aurangabad)', 
        sublabel: 'Same city • All colleges from Aurangabad & Sambhajinagar' 
      },
      { value: 'Bhandara', label: 'Bhandara' },
      { value: 'Buldhana', label: 'Buldhana' },
      { value: 'Chandrapur', label: 'Chandrapur' },
      { 
        value: 'Dharashiv', 
        label: 'Dharashiv (Osmanabad)', 
        sublabel: 'Same district • All colleges from Osmanabad & Dharashiv' 
      },
      { value: 'Dhule', label: 'Dhule' },
      { value: 'Gadchiroli', label: 'Gadchiroli' },
      { value: 'Gondia', label: 'Gondia' },
      { value: 'Hingoli', label: 'Hingoli' },
      { value: 'Jalgaon', label: 'Jalgaon' },
      { value: 'Jalna', label: 'Jalna' },
      { value: 'Kolhapur', label: 'Kolhapur' },
      { value: 'Latur', label: 'Latur' },
      { value: 'Mumbai', label: 'Mumbai City' },
      { value: 'Mumbai Suburban', label: 'Mumbai Suburban' },
      { value: 'Nagpur', label: 'Nagpur' },
      { value: 'Nanded', label: 'Nanded' },
      { value: 'Nandurbar', label: 'Nandurbar' },
      { value: 'Nashik', label: 'Nashik' },
      { value: 'Palghar', label: 'Palghar' },
      { value: 'Parbhani', label: 'Parbhani' },
      { value: 'Pune', label: 'Pune' },
      { value: 'Raigad', label: 'Raigad' },
      { value: 'Ratnagiri', label: 'Ratnagiri' },
      { value: 'Sangli', label: 'Sangli' },
      { value: 'Satara', label: 'Satara' },
      { value: 'Sindhudurg', label: 'Sindhudurg' },
      { value: 'Solapur', label: 'Solapur' },
      { value: 'Thane', label: 'Thane' },
      { value: 'Wardha', label: 'Wardha' },
      { value: 'Washim', label: 'Washim' },
      { value: 'Yavatmal', label: 'Yavatmal' },
    ];
  }, []);

  // Available Years
  const yearOptions = useMemo(() => {
    if (filterOptions?.years && filterOptions.years.length > 0) {
      return filterOptions.years.map((y) => ({ value: y.toString(), label: y.toString() }));
    }
    return [{ value: '2026', label: '2026' }];
  }, [filterOptions]);

  // Determine computed category query parameter
  const computedCategoryQuery = useMemo(() => {
    if (activePanel === 'ALL_INDIA') return 'AI';

    // Pure Lookup Mode (no candidate score/rank entered):
    // Show strictly the selected category/gender cutoffs.
    if (!hasCandidateScore) {
      if (reservationType === 'TFWS') return 'TFWS';
      if (reservationType === 'EWS') return 'EWS';
      if (reservationType === 'DEF') {
        return casteCategory ? `DEF%${casteCategory}` : 'DEF';
      }
      if (reservationType === 'PWD') {
        return casteCategory ? `PWD%${casteCategory}` : 'PWD';
      }
      if (reservationType === 'ORPHAN') return 'ORPHAN';
      if (reservationType === 'MI') return 'MI';

      // No special reservation:
      if (casteCategory) {
        const cat = casteCategory.toUpperCase();
        if (gender === 'ladies') {
          return `L${cat}`;
        } else if (gender === 'general') {
          return `G${cat}`;
        } else {
          // All Types: query both General and Ladies seats
          return `G${cat},L${cat}`;
        }
      }

      if (gender === 'ladies') {
        return 'L';
      } else if (gender === 'general') {
        return 'G';
      }
      return undefined;
    }

    // Candidate Recommendation Mode (Score or Rank is entered):
    // In MHT CET CAP, reserved category candidates also compete for General/Open merit seats (GOPEN, LOPEN).
    // Female candidates also compete for General (G...) seats in addition to Ladies (L...) seats.
    // When "All Types" is selected, evaluate recommendations across all quotas.
    const isFemale = gender === 'ladies';
    const isAllGender = gender === '' || gender === 'all';
    const includeLadies = isFemale || isAllGender;

    if (reservationType === 'TFWS') {
      return 'TFWS';
    }

    if (reservationType === 'EWS') {
      return includeLadies ? 'EWS,LOPEN,GOPEN' : 'EWS,GOPEN';
    }

    if (reservationType === 'DEF') {
      const defCode = casteCategory ? `DEF%${casteCategory}` : 'DEF';
      if (casteCategory && casteCategory.toUpperCase() !== 'OPEN') {
        return includeLadies
          ? `${defCode},L${casteCategory},G${casteCategory},LOPEN,GOPEN`
          : `${defCode},G${casteCategory},GOPEN`;
      }
      return includeLadies ? `${defCode},LOPEN,GOPEN` : `${defCode},GOPEN`;
    }

    if (reservationType === 'PWD') {
      const pwdCode = casteCategory ? `PWD%${casteCategory}` : 'PWD';
      if (casteCategory && casteCategory.toUpperCase() !== 'OPEN') {
        return includeLadies
          ? `${pwdCode},L${casteCategory},G${casteCategory},LOPEN,GOPEN`
          : `${pwdCode},G${casteCategory},GOPEN`;
      }
      return includeLadies ? `${pwdCode},LOPEN,GOPEN` : `${pwdCode},GOPEN`;
    }

    if (reservationType === 'ORPHAN' || reservationType === 'MI') {
      return includeLadies ? `${reservationType},LOPEN,GOPEN` : `${reservationType},GOPEN`;
    }

    // Standard caste category (reservationType === ''):
    if (casteCategory && casteCategory.toUpperCase() !== 'OPEN') {
      return includeLadies
        ? `L${casteCategory},G${casteCategory},LOPEN,GOPEN`
        : `G${casteCategory},GOPEN`;
    }

    // Caste is OPEN or unselected:
    if (includeLadies) {
      return 'LOPEN,GOPEN';
    }

    return 'GOPEN';
  }, [activePanel, reservationType, casteCategory, gender, hasCandidateScore]);

  // Computed district query parameter ensuring Sambhajinagar/Aurangabad and Dharashiv/Osmanabad match all colleges
  const computedDistrictQuery = useMemo(() => {
    if (selectedDistricts.length === 0) return undefined;
    const mapped = selectedDistricts.map((d) => {
      const lower = d.toLowerCase();
      if (lower.includes('sambhajinagar') || lower.includes('aurangabad')) {
        return 'Sambhajinagar';
      }
      if (lower.includes('dharashiv') || lower.includes('osmanabad')) {
        return 'Dharashiv';
      }
      return d;
    });
    return mapped.join(',');
  }, [selectedDistricts]);

  // Helper to format district name with historical alias
  const formatDistrictDisplay = (dist: string) => {
    if (!dist) return 'Maharashtra';
    const lower = dist.toLowerCase();
    if (lower.includes('sambhajinagar') || lower.includes('aurangabad')) {
      return 'Chhatrapati Sambhajinagar (Aurangabad)';
    }
    if (lower.includes('dharashiv') || lower.includes('osmanabad')) {
      return 'Dharashiv (Osmanabad)';
    }
    return dist;
  };

  // Query Cutoffs
  // Determine which rounds to query
  const roundsToQuery = useMemo(() => {
    if (selectedCapRounds.length > 0) return selectedCapRounds.map(Number);
    return [1, 2, 3, 4];
  }, [selectedCapRounds]);

  // Build common query params (shared across all round queries)
  const commonQueryParams = useMemo(() => ({
    page: 1,
    page_size: 500,
    year: capYear ? Number(capYear) : undefined,
    college_code: selectedColleges.length > 0 ? selectedColleges.join(',') : undefined,
    course: selectedCourses.length > 0 ? selectedCourses.join(',') : undefined,
    category_code: computedCategoryQuery,
    gender: (activePanel === 'ALL_INDIA' || hasCandidateScore || !gender || gender === 'all') ? undefined : (gender || undefined),
    city_district: computedDistrictQuery,
    max_percentile: scoreMode === 'percentile' && studentPercentile ? Number(studentPercentile) : undefined,
    min_merit: scoreMode === 'rank' && studentRank ? Number(studentRank) : undefined,
    rank_tolerance: scoreMode === 'rank' && rankTolerance ? Number(rankTolerance) : undefined,
    is_deleted: false as const,
    quota_group: activePanel,
    college_type: autonomyStatus || undefined,
    funding_type: collegeType || undefined,
  }), [capYear, selectedColleges, selectedCourses, computedCategoryQuery, gender, computedDistrictQuery, scoreMode, studentPercentile, studentRank, rankTolerance, activePanel, collegeType, autonomyStatus, hasCandidateScore]);

  // Fetch Round 1
  const { data: round1Data, isLoading: r1Loading, isError: r1Error, error: r1Err, refetch: r1Refetch } = useQuery({
    queryKey: ['cutoffsR1', commonQueryParams, selectedCapRounds.join(',')],
    queryFn: () => getCutoffs({ ...commonQueryParams, round_number: 1 }),
    enabled: hasSearched && roundsToQuery.includes(1),
  });

  // Fetch Round 2
  const { data: round2Data, isLoading: r2Loading, isError: r2Error, error: r2Err, refetch: r2Refetch } = useQuery({
    queryKey: ['cutoffsR2', commonQueryParams, selectedCapRounds.join(',')],
    queryFn: () => getCutoffs({ ...commonQueryParams, round_number: 2 }),
    enabled: hasSearched && roundsToQuery.includes(2),
  });

  // Fetch Round 3
  const { data: round3Data, isLoading: r3Loading, isError: r3Error, error: r3Err, refetch: r3Refetch } = useQuery({
    queryKey: ['cutoffsR3', commonQueryParams, selectedCapRounds.join(',')],
    queryFn: () => getCutoffs({ ...commonQueryParams, round_number: 3 }),
    enabled: hasSearched && roundsToQuery.includes(3),
  });

  // Fetch Round 4
  const { data: round4Data, isLoading: r4Loading, isError: r4Error, error: r4Err, refetch: r4Refetch } = useQuery({
    queryKey: ['cutoffsR4', commonQueryParams, selectedCapRounds.join(',')],
    queryFn: () => getCutoffs({ ...commonQueryParams, round_number: 4 }),
    enabled: hasSearched && roundsToQuery.includes(4),
  });

  // Combined loading / error state
  const isSearching = r1Loading || r2Loading || r3Loading || r4Loading;
  const isError = r1Error || r2Error || r3Error || r4Error;
  const error = r1Err || r2Err || r3Err || r4Err;
  const refetch = () => { r1Refetch(); r2Refetch(); r3Refetch(); r4Refetch(); };

  // Total counts info for display
  const totalInfo = useMemo(() => {
    const r1Total = round1Data?.total ?? 0;
    const r2Total = round2Data?.total ?? 0;
    const r3Total = round3Data?.total ?? 0;
    const r4Total = round4Data?.total ?? 0;
    return {
      total: r1Total + r2Total + r3Total + r4Total,
      r1Truncated: r1Total > 500,
      r2Truncated: r2Total > 500,
      r3Truncated: r3Total > 500,
      r4Truncated: r4Total > 500,
      anyTruncated: r1Total > 500 || r2Total > 500 || r3Total > 500 || r4Total > 500,
    };
  }, [round1Data, round2Data, round3Data, round4Data]);

  // Group cutoffs from ALL rounds by College + Course + Category + Seat Section
  const groupedRows: GroupedCutoffRow[] = useMemo(() => {
    const map = new Map<string, GroupedCutoffRow>();

    // Helper: process items from a specific round
    const processItems = (items: Cutoff[] | undefined, roundNum: 1 | 2 | 3 | 4) => {
      if (!items) return;
      items.forEach((item: Cutoff) => {
        // Strict college filter: if specific colleges are selected, only include matching colleges
        if (selectedColleges.length > 0) {
          const itemCode = item.college_code || '';
          const itemName = item.college_name || '';
          const matches =
            selectedColleges.includes(itemCode) ||
            selectedColleges.includes(itemName) ||
            selectedColleges.some((c) => collegeNameMap.get(c) === itemName);
          if (!matches) {
            return;
          }
        }

        // Determine college type and funding status
        const colMeta = item.college_code ? collegeMetaMap.get(item.college_code) : undefined;
        let effectiveType = colMeta?.type || 'Non-Autonomous';
        const colNameLower = item.college_name?.toLowerCase() || '';
        if (colNameLower.includes('autonomous') && !colNameLower.includes('non-autonomous') && !colNameLower.includes('non autonomous')) {
          effectiveType = 'Autonomous';
        }

        const isGov =
          (colMeta?.fundingType && colMeta.fundingType.toLowerCase().includes('government')) ||
          (colMeta?.status && (colMeta.status.toLowerCase().includes('government') || colMeta.status.toLowerCase().includes('university'))) ||
          (item.college_name && (
            item.college_name.toLowerCase().includes('government') ||
            item.college_name.toLowerCase().includes('govt') ||
            item.college_name.toLowerCase().includes('vjti') ||
            item.college_name.toLowerCase().includes('university department') ||
            item.college_name.toLowerCase().includes('institute of chemical technology') ||
            item.college_name.toLowerCase().includes('lahoti')
          ));

        // Filter by College Type (Government vs Private)
        if (collegeType) {
          if (collegeType === 'Government' && !isGov) {
            return;
          }
          if (collegeType === 'Private' && isGov) {
            return;
          }
        }

        // Filter by Status (web-scraped college profile status)
        if (selectedStatuses.length > 0) {
          const colStatus = colMeta?.status || (isGov ? 'Government' : 'Un-Aided');
          const matchesStatus = selectedStatuses.some((st) => {
            if (st.toLowerCase() === colStatus.toLowerCase()) return true;
            if (st === 'Un-Aided' && (colStatus.toLowerCase().includes('un-aided') || colStatus.toLowerCase().includes('private'))) return true;
            if (st === 'Government' && colStatus.toLowerCase().includes('government')) return true;
            return false;
          });
          if (!matchesStatus) {
            return;
          }
        }

        // Filter by Autonomy Status (Autonomous vs Non-Autonomous)
        if (autonomyStatus) {
          const isAutonomous = effectiveType.toLowerCase().trim() === 'autonomous';
          if (autonomyStatus === 'Autonomous' && !isAutonomous) {
            return;
          }
          if (autonomyStatus === 'Non-Autonomous' && isAutonomous) {
            return;
          }
        }

        // Filter out unintended categories (e.g. DEF, PWD, Ladies when seeking General)
        if (activePanel === 'STATE') {
          const itemCat = (item.category_code || '').toUpperCase();

          if (!hasCandidateScore) {
            // Mode 1: Pure Lookup Mode (No score/rank entered)
            // Show strictly the selected category/gender cutoffs.
            if (reservationType === '') {
              // Ensure no special reservation seats leak through
              if (
                itemCat.startsWith('DEF') ||
                itemCat.startsWith('PWD') ||
                itemCat.startsWith('TFWS') ||
                itemCat.startsWith('EWS') ||
                itemCat.startsWith('ORPHAN') ||
                itemCat.startsWith('MI')
              ) {
                return;
              }
              const catUpper = casteCategory ? casteCategory.toUpperCase() : '';
              if (catUpper) {
                if (gender === 'ladies') {
                  if (!itemCat.startsWith(`L${catUpper}`)) return;
                } else if (gender === 'general') {
                  if (!itemCat.startsWith(`G${catUpper}`)) return;
                } else {
                  // All Types: allow both G<Category> and L<Category>
                  if (!itemCat.startsWith(`G${catUpper}`) && !itemCat.startsWith(`L${catUpper}`)) {
                    return;
                  }
                }
              } else {
                if (gender === 'ladies') {
                  if (!itemCat.startsWith('L')) return;
                } else if (gender === 'general') {
                  if (!itemCat.startsWith('G')) return;
                }
                // All Types: allow both G and L
              }
            } else if (reservationType === 'DEF') {
              if (!itemCat.startsWith('DEF')) return;
              if (casteCategory && !itemCat.includes(casteCategory.toUpperCase())) return;
            } else if (reservationType === 'PWD') {
              if (!itemCat.startsWith('PWD')) return;
              if (casteCategory && !itemCat.includes(casteCategory.toUpperCase())) return;
            } else if (reservationType === 'TFWS') {
              if (!itemCat.startsWith('TFWS')) return;
            } else if (reservationType === 'EWS') {
              if (!itemCat.startsWith('EWS')) return;
            } else if (reservationType === 'ORPHAN') {
              if (!itemCat.startsWith('ORPHAN')) return;
            } else if (reservationType === 'MI') {
              if (!itemCat.startsWith('MI')) return;
            }
          } else {
            // Mode 2: Candidate Recommendation Mode (Score/Rank entered)
            // Reserved candidates also compete for GOPEN/LOPEN and G<Category> seats.
            const isFemale = gender === 'ladies';
            const isAllGender = gender === '' || gender === 'all';
            const includeLadies = isFemale || isAllGender;

            if (reservationType === 'TFWS') {
              if (!itemCat.startsWith('TFWS')) return;
            } else if (reservationType === 'EWS') {
              const allowed = includeLadies ? ['EWS', 'LOPEN', 'GOPEN'] : ['EWS', 'GOPEN'];
              if (!allowed.some((prefix) => itemCat.startsWith(prefix))) return;
            } else if (reservationType === 'DEF') {
              const catUpper = casteCategory ? casteCategory.toUpperCase() : '';
              const allowed = includeLadies
                ? ['DEF', ...(catUpper && catUpper !== 'OPEN' ? [`L${catUpper}`, `G${catUpper}`] : []), 'LOPEN', 'GOPEN']
                : ['DEF', ...(catUpper && catUpper !== 'OPEN' ? [`G${catUpper}`] : []), 'GOPEN'];
              if (!allowed.some((prefix) => itemCat.startsWith(prefix))) return;
            } else if (reservationType === 'PWD') {
              const catUpper = casteCategory ? casteCategory.toUpperCase() : '';
              const allowed = includeLadies
                ? ['PWD', ...(catUpper && catUpper !== 'OPEN' ? [`L${catUpper}`, `G${catUpper}`] : []), 'LOPEN', 'GOPEN']
                : ['PWD', ...(catUpper && catUpper !== 'OPEN' ? [`G${catUpper}`] : []), 'GOPEN'];
              if (!allowed.some((prefix) => itemCat.startsWith(prefix))) return;
            } else if (reservationType === 'ORPHAN') {
              const allowed = includeLadies ? ['ORPHAN', 'LOPEN', 'GOPEN'] : ['ORPHAN', 'GOPEN'];
              if (!allowed.some((prefix) => itemCat.startsWith(prefix))) return;
            } else if (reservationType === 'MI') {
              const allowed = includeLadies ? ['MI', 'LOPEN', 'GOPEN'] : ['MI', 'GOPEN'];
              if (!allowed.some((prefix) => itemCat.startsWith(prefix))) return;
            } else {
              // reservationType === ''
              // Reject other special reservations (DEF, PWD, TFWS, etc.) unless requested
              if (
                itemCat.startsWith('DEF') ||
                itemCat.startsWith('PWD') ||
                itemCat.startsWith('TFWS') ||
                itemCat.startsWith('EWS') ||
                itemCat.startsWith('ORPHAN') ||
                itemCat.startsWith('MI')
              ) {
                return;
              }

              const catUpper = casteCategory ? casteCategory.toUpperCase() : '';
              let allowedPrefixes: string[] = [];

              if (catUpper && catUpper !== 'OPEN') {
                if (includeLadies) {
                  allowedPrefixes = [`L${catUpper}`, `G${catUpper}`, 'LOPEN', 'GOPEN'];
                } else {
                  allowedPrefixes = [`G${catUpper}`, 'GOPEN'];
                }
              } else {
                if (includeLadies) {
                  allowedPrefixes = ['LOPEN', 'GOPEN'];
                } else {
                  allowedPrefixes = ['GOPEN'];
                }
              }

              if (!allowedPrefixes.some((prefix) => itemCat.startsWith(prefix))) {
                return;
              }
            }
          }
        }

        const collegeCode = item.college_code || 'N/A';
        const courseCode = item.course_code || 'N/A';
        const categoryCode = item.category_code || 'N/A';
        const seatSection = item.seat_section || 'STATE_LEVEL';
        const stage = item.stage || 'I';

        const key = `${collegeCode}_${courseCode}_${categoryCode}_${seatSection}_${stage}`;

        if (!map.has(key)) {
          map.set(key, {
            key,
            collegeCode,
            collegeName: item.college_name || 'Unknown College',
            district: formatDistrictDisplay(item.district || item.city || colMeta?.district || colMeta?.city || 'Maharashtra'),
            collegeType: effectiveType,
            courseCode,
            courseName: item.course_name || 'Engineering Course',
            categoryCode,
            seatSection,
            gender: item.gender,
            stage,
            rounds: {
              1: null,
              2: null,
              3: null,
              4: null,
            },
          });
        }

        const row = map.get(key)!;
        row.rounds[roundNum] = {
          percentile: item.percentile !== undefined && item.percentile !== null ? Number(item.percentile) : undefined,
          meritNumber: item.merit_number !== undefined && item.merit_number !== null ? Number(item.merit_number) : undefined,
        };
      });
    };

    // Process round data only for rounds that were requested
    if (roundsToQuery.includes(1)) processItems(round1Data?.items, 1);
    if (roundsToQuery.includes(2)) processItems(round2Data?.items, 2);
    if (roundsToQuery.includes(3)) processItems(round3Data?.items, 3);
    if (roundsToQuery.includes(4)) processItems(round4Data?.items, 4);

    const allRows = Array.from(map.values());

    // Helper to test if a candidate qualifies for a round's cutoff
    const isRoundEligible = (roundData: { percentile?: number; meritNumber?: number } | null | undefined): boolean => {
      if (!roundData) return false;
      if (scoreMode === 'percentile') {
        const studentScore = studentPercentile ? Number(studentPercentile) : null;
        return (
          studentScore !== null &&
          roundData.percentile !== undefined &&
          roundData.percentile !== null &&
          roundData.percentile <= studentScore
        );
      } else if (scoreMode === 'rank') {
        const studentRankNum = studentRank ? Number(studentRank) : null;
        const toleranceNum = rankTolerance ? Number(rankTolerance) : 0;
        return (
          studentRankNum !== null &&
          roundData.meritNumber !== undefined &&
          roundData.meritNumber !== null &&
          roundData.meritNumber >= Math.max(1, studentRankNum - toleranceNum)
        );
      }
      return false;
    };

    const activeRounds = selectedCapRounds.length > 0 ? selectedCapRounds.map(Number) : [1, 2, 3, 4];

    // Filter rows based on eligibility in the selected round(s)
    // Requirement: When candidate score is entered, in result show ONLY colleges for which candidate is eligible for selected round(s)
    const rows = allRows.filter((row) => {
      if (!hasCandidateScore) {
        // Pure lookup mode: row must have cutoff data in at least one of the active rounds
        return activeRounds.some((r) => row.rounds[r as 1 | 2 | 3 | 4] !== null);
      }

      // Candidate Recommendation Mode:
      // Candidate MUST be eligible in at least one of the selected rounds
      return activeRounds.some((r) => isRoundEligible(row.rounds[r as 1 | 2 | 3 | 4]));
    });

    // Helper to get best round value for sorting across active rounds
    const getBestRoundVal = (row: GroupedCutoffRow, field: 'percentile' | 'meritNumber') => {
      for (const r of activeRounds) {
        const val = row.rounds[r as 1 | 2 | 3 | 4]?.[field];
        if (val !== undefined && val !== null) return val;
      }
      for (const r of [1, 2, 3, 4]) {
        const val = row.rounds[r as 1 | 2 | 3 | 4]?.[field];
        if (val !== undefined && val !== null) return val;
      }
      return undefined;
    };

    // Sort rows
    return rows.sort((a, b) => {
      if (sortBy === 'college') {
        return a.collegeName.localeCompare(b.collegeName);
      }
      if (sortBy === 'course') {
        return a.courseName.localeCompare(b.courseName);
      }
      if (sortBy === 'merit_asc') {
        const mA = getBestRoundVal(a, 'meritNumber') ?? 999999999;
        const mB = getBestRoundVal(b, 'meritNumber') ?? 999999999;
        return mA - mB;
      }
      if (sortBy === 'merit_desc') {
        const mA = getBestRoundVal(a, 'meritNumber') ?? -1;
        const mB = getBestRoundVal(b, 'meritNumber') ?? -1;
        return mB - mA;
      }
      
      const pA = getBestRoundVal(a, 'percentile') ?? -1;
      const pB = getBestRoundVal(b, 'percentile') ?? -1;

      if (sortBy === 'percentile_asc') {
        return pA - pB;
      }
      // percentile_desc
      return pB - pA;
    });
  }, [
    round1Data,
    round2Data,
    round3Data,
    round4Data,
    collegeMetaMap,
    collegeType,
    selectedStatuses,
    autonomyStatus,
    selectedColleges,
    sortBy,
    activePanel,
    reservationType,
    casteCategory,
    gender,
    hasCandidateScore,
    selectedCapRounds,
    roundsToQuery,
    scoreMode,
    studentPercentile,
    studentRank,
    rankTolerance,
  ]);

  // Filter grouped rows by quick search input
  const filteredGroupedRows = useMemo(() => {
    if (!tableFilter.trim()) return groupedRows;
    const q = tableFilter.toLowerCase();
    return groupedRows.filter(
      (r) =>
        r.collegeName.toLowerCase().includes(q) ||
        r.collegeCode.toLowerCase().includes(q) ||
        r.courseName.toLowerCase().includes(q) ||
        r.categoryCode.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q)
    );
  }, [groupedRows, tableFilter]);

  // Switch score mode between Percentile and Rank - strictly mutually exclusive
  const handleScoreModeChange = (mode: 'percentile' | 'rank') => {
    setScoreMode(mode);
    if (mode === 'percentile') {
      setStudentRank(''); // Allow only one at a time
      if (sortBy === 'merit_asc' || sortBy === 'merit_desc') {
        setSortBy('percentile_desc');
      }
    } else {
      setStudentPercentile(''); // Allow only one at a time
      if (sortBy === 'percentile_desc' || sortBy === 'percentile_asc') {
        setSortBy('merit_asc');
      }
    }
  };

  // Handle Find Colleges
  const handleFindColleges = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setHasSearched(true);
    refetch();

    // Save to Search History
    const currentFilters: SearchHistoryFilters = {
      college: selectedColleges.join(','),
      course: selectedCourses.join(','),
      collegeType,
      autonomyStatus,
      status: selectedStatuses.join(','),
      category: casteCategory,
      reservation: reservationType,
      gender: activePanel === 'ALL_INDIA' ? '' : gender,
      district: selectedDistricts.join(','),
      year: capYear,
      round: selectedCapRounds.join(','),
      percentile: scoreMode === 'percentile' && studentPercentile ? studentPercentile : undefined,
      rank: scoreMode === 'rank' && studentRank ? studentRank : undefined,
      rankTolerance: scoreMode === 'rank' && rankTolerance ? rankTolerance : undefined,
      scoreMode,
    };

    saveSearchHistory(currentFilters, groupedRows.length);

    // Sync search parameters to URL for bookmarking / sharing
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('panel', activePanel === 'ALL_INDIA' ? 'all_india' : 'state');
      if (selectedColleges.length > 0) p.set('college', selectedColleges.join(',')); else p.delete('college');
      if (selectedCourses.length > 0) p.set('course', selectedCourses.join(',')); else p.delete('course');
      if (collegeType) p.set('collegeType', collegeType); else p.delete('collegeType');
      if (autonomyStatus) p.set('autonomy', autonomyStatus); else p.delete('autonomy');
      if (selectedStatuses.length > 0) p.set('status', selectedStatuses.join(',')); else p.delete('status');
      if (casteCategory && activePanel !== 'ALL_INDIA') p.set('category', casteCategory); else p.delete('category');
      if (reservationType && activePanel !== 'ALL_INDIA') p.set('reservation', reservationType); else p.delete('reservation');
      if (gender && activePanel !== 'ALL_INDIA') p.set('gender', gender); else p.delete('gender');
      if (selectedDistricts.length > 0) p.set('district', selectedDistricts.join(',')); else p.delete('district');
      if (capYear) p.set('year', capYear); else p.delete('year');
      if (selectedCapRounds.length > 0) p.set('round', selectedCapRounds.join(',')); else p.delete('round');
      
      if (scoreMode === 'percentile' && studentPercentile) {
        p.set('percentile', studentPercentile);
        p.set('scoreMode', 'percentile');
        p.delete('rank');
        p.delete('rank_tolerance');
      } else if (scoreMode === 'rank' && studentRank) {
        p.set('rank', studentRank);
        p.set('scoreMode', 'rank');
        if (rankTolerance) p.set('rank_tolerance', rankTolerance); else p.delete('rank_tolerance');
        p.delete('percentile');
      } else {
        p.delete('percentile');
        p.delete('rank');
        p.delete('rank_tolerance');
        p.delete('scoreMode');
      }
      return p;
    });

    toast.success('Search executed', { duration: 2000 });
  };

  // Handle Reset Filters
  const handleResetFilters = () => {
    setSelectedColleges([]);
    setSelectedCourses([]);
    setSelectedStatuses([]);
    setCollegeType('');
    setAutonomyStatus('');
    setCasteCategory('');
    setReservationType('');
    setGender('');
    setSelectedDistricts([]);
    setCapYear(filterOptions?.years?.[0]?.toString() || '2026');
    setSelectedCapRounds([]);
    setStudentPercentile('');
    setStudentRank('');
    setRankTolerance('');
    setScoreMode('percentile');
    setTableFilter('');
    setSortBy('percentile_desc');
    setSearchParams({});
    toast.success('Filters reset to default');
  };

  // Build active filter chips
  const activeChips: ActiveFilter[] = useMemo(() => {
    const chips: ActiveFilter[] = [];
    selectedColleges.forEach((col) => {
      const displayName = collegeNameMap.get(col) || col;
      chips.push({ id: `college:${col}`, label: 'College', value: displayName });
    });
    selectedCourses.forEach((c) => {
      chips.push({ id: `course:${c}`, label: 'Branch', value: c });
    });
    selectedStatuses.forEach((st) => {
      chips.push({ id: `status:${st}`, label: 'Status', value: st });
    });
    if (collegeType) {
      chips.push({ id: 'collegeType', label: 'Type', value: collegeType });
    }
    if (autonomyStatus) {
      chips.push({ id: 'autonomyStatus', label: 'Autonomy', value: autonomyStatus });
    }
    if (casteCategory) {
      const found = CASTE_CATEGORIES.find((c) => c.value === casteCategory);
      chips.push({ id: 'category', label: 'Caste', value: found ? found.label.split(' ')[0] : casteCategory });
    }
    if (reservationType) {
      const found = RESERVATION_TYPES.find((r) => r.value === reservationType);
      chips.push({ id: 'reservation', label: 'Reservation', value: found ? found.label.split(' ')[0] : reservationType });
    }
    if (activePanel !== 'ALL_INDIA') {
      if (gender === 'ladies') {
        chips.push({ id: 'gender', label: 'Gender Quota', value: 'Ladies Only (L)' });
      } else if (gender === 'general') {
        chips.push({ id: 'gender', label: 'Gender Quota', value: 'General Only (G)' });
      }
    }
    selectedDistricts.forEach((d) => {
      const found = districtOptions.find((opt) => opt.value === d);
      chips.push({ id: `district:${d}`, label: 'District', value: found ? found.label : d });
    });
    selectedCapRounds.forEach((r) => {
      chips.push({ id: `round:${r}`, label: 'CAP Round', value: `Round ${r}` });
    });
    if (scoreMode === 'percentile' && studentPercentile) {
      chips.push({ id: 'percentile', label: 'Score', value: `≤ ${Number(studentPercentile).toFixed(4)}%` });
    }
    if (scoreMode === 'rank' && studentRank) {
      const tolText = rankTolerance && Number(rankTolerance) > 0 ? ` (±${Number(rankTolerance).toLocaleString()} buffer)` : '';
      chips.push({ id: 'rank', label: 'Merit Rank', value: `≤ #${Number(studentRank).toLocaleString()}${tolText}` });
      if (rankTolerance && Number(rankTolerance) > 0) {
        chips.push({ id: 'rank_tolerance', label: 'Rank Tolerance', value: `+${Number(rankTolerance).toLocaleString()} Ranks` });
      }
    }
    return chips;
  }, [selectedColleges, selectedCourses, selectedStatuses, collegeType, autonomyStatus, casteCategory, reservationType, gender, selectedDistricts, districtOptions, selectedCapRounds, scoreMode, studentPercentile, studentRank, rankTolerance, activePanel]);

  const handleRemoveChip = (id: string) => {
    if (id.startsWith('college:')) {
      const col = id.replace('college:', '');
      setSelectedColleges((prev) => prev.filter((item) => item !== col));
      return;
    }
    if (id.startsWith('course:')) {
      const c = id.replace('course:', '');
      setSelectedCourses((prev) => prev.filter((item) => item !== c));
      return;
    }
    if (id.startsWith('status:')) {
      const st = id.replace('status:', '');
      setSelectedStatuses((prev) => prev.filter((item) => item !== st));
      return;
    }
    if (id.startsWith('district:')) {
      const d = id.replace('district:', '');
      setSelectedDistricts((prev) => prev.filter((item) => item !== d));
      return;
    }
    if (id.startsWith('round:')) {
      const r = id.replace('round:', '');
      setSelectedCapRounds((prev) => prev.filter((item) => item !== r));
      return;
    }
    switch (id) {
      case 'collegeType':
        setCollegeType('');
        break;
      case 'autonomyStatus':
        setAutonomyStatus('');
        break;
      case 'category':
        setCasteCategory('');
        break;
      case 'reservation':
        setReservationType('');
        break;
      case 'gender':
        setGender('');
        break;
      case 'round':
        setSelectedCapRounds([]);
        break;
      case 'percentile':
        setStudentPercentile('');
        break;
      case 'rank':
        setStudentRank('');
        break;
      case 'rank_tolerance':
        setRankTolerance('');
        break;
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredGroupedRows.length === 0) {
      toast.error('No results to export');
      return;
    }

    const headers = [
      'College Code',
      'College Name',
      'District',
      'College Type',
      'Course Code',
      'Course Name',
      'Category',
      'Seat Section',
      'Round 1 Cutoff %',
      'Round 1 Merit',
      'Round 2 Cutoff %',
      'Round 2 Merit',
      'Round 3 Cutoff %',
      'Round 3 Merit',
      'Round 4 Cutoff %',
      'Round 4 Merit',
    ];

    const rows = filteredGroupedRows.map((r) => [
      `"${r.collegeCode}"`,
      `"${r.collegeName.replace(/"/g, '""')}"`,
      `"${r.district}"`,
      `"${r.collegeType}"`,
      `"${r.courseCode}"`,
      `"${r.courseName.replace(/"/g, '""')}"`,
      `"${r.categoryCode}"`,
      `"${r.seatSection}"`,
      r.rounds[1]?.percentile !== undefined ? r.rounds[1]?.percentile : 'N/A',
      r.rounds[1]?.meritNumber !== undefined ? r.rounds[1]?.meritNumber : 'N/A',
      r.rounds[2]?.percentile !== undefined ? r.rounds[2]?.percentile : 'N/A',
      r.rounds[2]?.meritNumber !== undefined ? r.rounds[2]?.meritNumber : 'N/A',
      r.rounds[3]?.percentile !== undefined ? r.rounds[3]?.percentile : 'N/A',
      r.rounds[3]?.meritNumber !== undefined ? r.rounds[3]?.meritNumber : 'N/A',
      r.rounds[4]?.percentile !== undefined ? r.rounds[4]?.percentile : 'N/A',
      r.rounds[4]?.meritNumber !== undefined ? r.rounds[4]?.meritNumber : 'N/A',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `mhtcet_cutoffs_${capYear}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Cutoff comparison exported to CSV');
  };

  // Format round cell - only highlights cutoff percentile and rank for the selected round(s)
  const renderRoundCell = (
    roundData: { percentile?: number; meritNumber?: number } | null,
    roundNum: number
  ) => {
    if (!roundData || (roundData.percentile === undefined && roundData.meritNumber === undefined)) {
      return (
        <span className="inline-block px-2 py-0.5 text-xs font-mono font-medium text-gray-400 bg-gray-50 border border-gray-100 rounded">
          N/A
        </span>
      );
    }

    const studentScore = scoreMode === 'percentile' && studentPercentile ? Number(studentPercentile) : null;
    const studentRankNum = scoreMode === 'rank' && studentRank ? Number(studentRank) : null;
    const toleranceNum = rankTolerance ? Number(rankTolerance) : 0;

    const isEligibleByPercentile = studentScore !== null && roundData.percentile !== undefined && roundData.percentile <= studentScore;
    const percentileMargin = isEligibleByPercentile && roundData.percentile !== undefined ? (studentScore - roundData.percentile).toFixed(2) : null;

    const isStrictlyEligibleByRank = studentRankNum !== null && roundData.meritNumber !== undefined && roundData.meritNumber >= studentRankNum;
    const isWithinToleranceByRank = !isStrictlyEligibleByRank && studentRankNum !== null && roundData.meritNumber !== undefined && roundData.meritNumber >= Math.max(1, studentRankNum - toleranceNum);
    const rankMargin = isStrictlyEligibleByRank && roundData.meritNumber !== undefined ? (roundData.meritNumber - studentRankNum) : null;
    const rankToleranceDelta = isWithinToleranceByRank && roundData.meritNumber !== undefined ? (studentRankNum - roundData.meritNumber) : null;

    const isEligible = isEligibleByPercentile || isStrictlyEligibleByRank || isWithinToleranceByRank;

    // Check if this round is selected in the round filter
    // If no specific rounds are selected (selectedCapRounds is empty), all rounds are active
    const isRoundSelected = selectedCapRounds.length === 0 || selectedCapRounds.includes(roundNum.toString());

    // Highlight ONLY when candidate score is entered, candidate is eligible, AND this round is in selected round(s)
    const shouldHighlight = hasCandidateScore && isRoundSelected && isEligible;

    if (scoreMode === 'rank') {
      return (
        <div className="flex flex-col items-end">
          <div className="flex items-center gap-1">
            {shouldHighlight && isStrictlyEligibleByRank && (
              <span
                className="inline-flex items-center text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded ring-1 ring-emerald-200"
                title={`Eligible in Round ${roundNum}: Closing rank (#${roundData.meritNumber?.toLocaleString()}) accepted candidate's rank (#${studentRankNum?.toLocaleString()}) with ${rankMargin?.toLocaleString()} rank buffer`}
              >
                ✓
              </span>
            )}
            {shouldHighlight && isWithinToleranceByRank && (
              <span
                className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 px-1 rounded ring-1 ring-amber-300"
                title={`Aspirational in Round ${roundNum}: Closing rank (#${roundData.meritNumber?.toLocaleString()}) is within tolerance (-${rankToleranceDelta?.toLocaleString()} ranks of candidate)`}
              >
                ⚡ Reach
              </span>
            )}
            <span
              className={`font-mono text-sm ${
                shouldHighlight && isStrictlyEligibleByRank
                  ? 'text-emerald-700 font-bold bg-emerald-50/70 px-1 rounded'
                  : shouldHighlight && isWithinToleranceByRank
                  ? 'text-amber-800 font-bold bg-amber-50/70 px-1 rounded'
                  : 'text-gray-900 font-semibold'
              }`}
            >
              {roundData.meritNumber !== undefined ? `#${roundData.meritNumber.toLocaleString()}` : 'N/A'}
            </span>
          </div>
          {roundData.percentile !== undefined && (
            <span className={`text-[11px] font-mono ${
              shouldHighlight && isStrictlyEligibleByRank
                ? 'text-emerald-600 font-medium'
                : shouldHighlight && isWithinToleranceByRank
                ? 'text-amber-700 font-medium'
                : 'text-gray-500'
            }`}>
              {roundData.percentile.toFixed(4)}%
            </span>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-end">
        <div className="flex items-center gap-1">
          {shouldHighlight && (
            <span
              className="inline-flex items-center text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded ring-1 ring-emerald-200"
              title={`Eligible in Round ${roundNum}: Student score is ${percentileMargin}% above cutoff`}
            >
              ✓
            </span>
          )}
          <span
            className={`font-mono text-sm ${
              shouldHighlight
                ? 'text-emerald-700 font-bold bg-emerald-50/70 px-1 rounded'
                : 'text-gray-900 font-semibold'
            }`}
          >
            {roundData.percentile !== undefined ? `${roundData.percentile.toFixed(4)}%` : 'N/A'}
          </span>
        </div>
        {roundData.meritNumber !== undefined && (
          <span className={`text-[11px] font-mono ${shouldHighlight ? 'text-emerald-600 font-medium' : 'text-gray-500'}`}>
            Merit #{roundData.meritNumber.toLocaleString()}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-gray-900 tracking-tight">Cutoff Search & Counselling</h1>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Select student preferences below to evaluate cutoff percentiles and merit ranks across CAP Rounds 1–4.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              className="flex items-center gap-1.5 text-gray-600 hover:text-gray-900"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </Button>
          </div>
        </div>
      </div>

      <SectionSummaryCards
        institutesCount={
          filterOptions?.colleges
            ? new Set(filterOptions.colleges.map((c) => c.college_code || c.college_name)).size
            : undefined
        }
        coursesCount={
          filterOptions?.courses
            ? new Set(filterOptions.courses.map((c) => c.course_name.trim())).size
            : undefined
        }
        institutesSubtitle="Across CAP Rounds 1–4"
        coursesSubtitle="Unique Engineering Branches"
        accentColor="blue"
        isLoading={isFilterOptionsLoading}
      />

      {/* Dual Panel Switcher Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 shadow-md">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 bg-slate-950/90 p-1.5 rounded-lg border border-slate-800 w-full md:w-auto">
            <button
              type="button"
              onClick={() => {
                setActivePanel('STATE');
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  p.set('panel', 'state');
                  return p;
                });
              }}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-xs font-bold transition-all ${
                activePanel === 'STATE'
                  ? 'bg-primary-600 text-white shadow-sm ring-1 ring-primary-500'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Building2 className="w-4 h-4 text-primary-300" />
              <span>MHT-CET (Maharashtra State)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivePanel('ALL_INDIA');
                setCasteCategory('');
                setReservationType('');
                setGender('');
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  p.set('panel', 'all_india');
                  p.delete('category');
                  p.delete('reservation');
                  p.delete('gender');
                  return p;
                });
              }}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-xs font-bold transition-all ${
                activePanel === 'ALL_INDIA'
                  ? 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-500'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Sparkles className="w-4 h-4 text-indigo-300" />
              <span>MHT-CET (All India Cutoff)</span>
            </button>

            <Link
              to="/josaa"
              className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800/80 transition-all border border-transparent hover:border-slate-700"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>JoSAA (IIT / NIT / IIIT)</span>
            </Link>

            <Link
              to="/csab"
              className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800/80 transition-all border border-transparent hover:border-slate-700"
            >
              <Building className="w-4 h-4 text-teal-400" />
              <span>CSAB Special (NIT / IIIT)</span>
            </Link>
          </div>

          <div className="text-right px-2 hidden lg:block">
            <span className="text-xs font-bold text-slate-200">
              {activePanel === 'STATE' ? '🏛️ Maharashtra State Candidate Quotas' : '🌐 All India / JEE Main Candidate Quotas'}
            </span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {activePanel === 'STATE'
                ? 'Evaluating GOPEN, LOPEN, OBC, SC, ST, EWS, TFWS State Merit'
                : 'Evaluating JEE Main Percentile & All India Merit Ranks across Institutes'}
            </p>
          </div>
        </div>
      </div>

      {/* STEP 1: Student Preference Form */}
      <form onSubmit={handleFindColleges} className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary-600 text-white text-xs font-bold">
              1
            </span>
            <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wider">
              Student Preference Form
            </h2>
          </div>
          <span className="text-xs text-gray-500">Fill answers given by candidate</span>
        </div>

        <div className="p-5 space-y-6">
          {/* Section A: Academic Preference */}
          <div>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-primary-600" />
              Academic & Course Preference
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Branch / Course */}
              <div>
                <SearchableSelect
                  label="Preferred Branch / Course"
                  placeholder="Select branches..."
                  options={courseOptions}
                  multiple={true}
                  values={selectedCourses}
                  onMultiChange={setSelectedCourses}
                  helperText={
                    selectedCourses.length > 0
                      ? `${selectedCourses.length} branch(es) selected`
                      : 'Leave as "All Branches" for all disciplines'
                  }
                />
              </div>

              {/* Candidate Score: Percentile OR Rank (Strictly Mutually Exclusive) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-gray-700">
                    {scoreMode === 'percentile'
                      ? (activePanel === 'STATE' ? "Student's MHT-CET Percentile" : "Student's AI / JEE Percentile")
                      : (activePanel === 'STATE' ? "State Merit Rank (SML)" : "All India Merit Rank (AI Rank)")}
                  </label>
                  {/* Mode Selector - Only one allowed at a time */}
                  <div className="inline-flex items-center rounded-lg p-0.5 bg-gray-100 border border-gray-200">
                    <button
                      type="button"
                      onClick={() => handleScoreModeChange('percentile')}
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-md transition-all ${
                        scoreMode === 'percentile'
                          ? 'bg-white text-primary-700 shadow-sm'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                      title="Filter by candidate percentile"
                    >
                      % Percentile
                    </button>
                    <button
                      type="button"
                      onClick={() => handleScoreModeChange('rank')}
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-md transition-all ${
                        scoreMode === 'rank'
                          ? 'bg-white text-primary-700 shadow-sm'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                      title="Filter by candidate merit rank"
                    >
                      # Merit Rank
                    </button>
                  </div>
                </div>

                {scoreMode === 'percentile' ? (
                  <div className="relative">
                    <input
                      type="number"
                      step="0.0000001"
                      min="0"
                      max="100"
                      placeholder="e.g. 85.1234567"
                      value={studentPercentile}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || (Number(val) >= 0 && Number(val) <= 100)) {
                          setStudentPercentile(val);
                          setStudentRank(''); // Allow only one at a time
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400"
                    />
                    {studentPercentile && (
                      <button
                        type="button"
                        onClick={() => setStudentPercentile('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs"
                        title="Clear score"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      placeholder={activePanel === 'STATE' ? 'e.g. 15420 (State Merit Rank)' : 'e.g. 23500 (All India Rank)'}
                      value={studentRank}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || (Number(val) >= 1 && Number.isInteger(Number(val)))) {
                          setStudentRank(val);
                          setStudentPercentile(''); // Allow only one at a time
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400"
                    />
                    {studentRank && (
                      <button
                        type="button"
                        onClick={() => setStudentRank('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs"
                        title="Clear rank"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}

                {scoreMode === 'rank' && (
                  <div className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <span>Rank Tolerance Buffer</span>
                        <span className="text-[10px] font-normal text-slate-500">(±x ranks)</span>
                      </label>
                      <span className="text-[10px] font-semibold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded border border-primary-200">
                        Shows Aspirational Colleges
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="e.g. 1000"
                        value={rankTolerance}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || Number(val) >= 0) setRankTolerance(val);
                        }}
                        className="w-28 px-2 py-1 text-xs border border-gray-300 rounded font-mono focus:ring-1 focus:ring-primary-500 focus:outline-none"
                      />
                      <div className="flex items-center gap-1 flex-wrap">
                        {['0', '500', '1000', '2500', '5000'].map((preset) => {
                          const isSelected = (preset === '0' && (!rankTolerance || rankTolerance === '0')) || rankTolerance === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setRankTolerance(preset === '0' ? '' : preset)}
                              className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors ${
                                isSelected
                                  ? 'bg-primary-600 text-white font-bold shadow-2xs'
                                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-100'
                              }`}
                            >
                              {preset === '0' ? 'Exact (0)' : `+${Number(preset).toLocaleString()}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <p className="mt-1 text-xs text-gray-500">
                  {scoreMode === 'percentile'
                    ? (studentPercentile
                        ? `Shows colleges with cutoff ≤ ${Number(studentPercentile).toFixed(4)}%`
                        : 'Enter percentile (0–100) to see recommended colleges')
                    : (studentRank
                        ? `Shows colleges with closing rank ≥ #${Math.max(1, Number(studentRank) - (Number(rankTolerance) || 0)).toLocaleString()} ${rankTolerance && Number(rankTolerance) > 0 ? `(including +${Number(rankTolerance).toLocaleString()} tolerance)` : ''}`
                        : 'Enter merit rank to see colleges where you qualify')}
                </p>
              </div>

              {/* CAP Year */}
              <div>
                <Select
                  label="CAP Admission Year"
                  value={capYear}
                  onChange={(e) => setCapYear(e.target.value)}
                  options={yearOptions}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Section B: Student Reservation & Caste */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary-600" />
                Category & Reservation Quota
              </h3>
              {activePanel === 'ALL_INDIA' && (
                <span className="text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  ℹ️ All India Quota is purely merit-based (JEE Main / AI Merit). State caste, reservation, and gender quotas do not apply.
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {/* Caste Category */}
              <div>
                <Select
                  label="Caste Category"
                  value={activePanel === 'ALL_INDIA' ? '' : casteCategory}
                  onChange={(e) => setCasteCategory(e.target.value)}
                  options={CASTE_CATEGORIES}
                  disabled={activePanel === 'ALL_INDIA'}
                />
              </div>

              {/* Reservation Type */}
              <div>
                <Select
                  label="Reservation Type"
                  value={activePanel === 'ALL_INDIA' ? '' : reservationType}
                  onChange={(e) => setReservationType(e.target.value)}
                  options={RESERVATION_TYPES}
                  disabled={activePanel === 'ALL_INDIA'}
                />
              </div>

              {/* Gender */}
              <div>
                <Select
                  label="Gender / Quota"
                  value={activePanel === 'ALL_INDIA' ? '' : gender}
                  onChange={(e) => setGender(e.target.value)}
                  options={GENDER_OPTIONS}
                  disabled={activePanel === 'ALL_INDIA'}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Section C: College & Location Preferences */}
          <div>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-primary-600" />
              College Name, Type & Location Preferences
            </h3>

            {/* Preferred College(s) Multi-Select Dropdown with Checkbox */}
            <div className="mb-4">
              <SearchableSelect
                label="Preferred College(s) / Institute Name"
                placeholder="Search college name or code (e.g. COEP, VJTI, SPIT, 06274)..."
                options={collegeOptions}
                multiple={true}
                values={selectedColleges}
                onMultiChange={setSelectedColleges}
                helperText={
                  selectedColleges.length > 0
                    ? `${selectedColleges.length} college(s) selected`
                    : 'Search and select one or multiple colleges with checkboxes (leave blank for all colleges)'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Status (Multi-Select with Checkboxes from Web-Scraped Institute Profiles) */}
              <div>
                <SearchableSelect
                  label="Status (College Profile)"
                  placeholder="Select college status..."
                  options={statusOptions}
                  multiple={true}
                  values={selectedStatuses}
                  onMultiChange={setSelectedStatuses}
                  helperText={
                    selectedStatuses.length > 0
                      ? `${selectedStatuses.length} status(es) selected`
                      : 'Web-scraped profile statuses (Un-Aided, Govt, etc.)'
                  }
                />
              </div>

              {/* Autonomy Status (Autonomous / Non-Autonomous) */}
              <div>
                <Select
                  label="Autonomy Status"
                  value={autonomyStatus}
                  onChange={(e) => setAutonomyStatus(e.target.value)}
                  options={AUTONOMY_STATUSES}
                />
              </div>

              {/* District */}
              <div>
                <SearchableSelect
                  label="District(s) / City"
                  placeholder="Select districts..."
                  options={districtOptions}
                  multiple={true}
                  values={selectedDistricts}
                  onMultiChange={setSelectedDistricts}
                  helperText={
                    selectedDistricts.length > 0
                      ? `${selectedDistricts.length} district(s) selected`
                      : 'Searchable Maharashtra district list'
                  }
                />
              </div>

              {/* CAP Round Filter - Multi-Select Checklist & Options */}
              <div>
                <SearchableSelect
                  label="CAP Round Filter (Multi-Select)"
                  placeholder="All Rounds (Rounds 1 – 4)"
                  multiple={true}
                  values={selectedCapRounds}
                  onMultiChange={setSelectedCapRounds}
                  options={ROUND_OPTIONS}
                  helperText={
                    selectedCapRounds.length > 0
                      ? `${selectedCapRounds.length} round(s) selected • Evaluates eligibility only for checked round(s)`
                      : 'Multi-select CAP rounds with checklist, or leave blank for All Rounds'
                  }
                />
                {/* Inline Round Checklist Pills */}
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="text-[11px] text-gray-500 font-medium mr-0.5">Quick rounds:</span>
                  {['1', '2', '3', '4'].map((r) => {
                    const isChecked = selectedCapRounds.includes(r);
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          if (isChecked) {
                            setSelectedCapRounds(selectedCapRounds.filter((x) => x !== r));
                          } else {
                            setSelectedCapRounds([...selectedCapRounds, r]);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs transition-all ${
                          isChecked
                            ? 'bg-primary-600 text-white font-bold shadow-2xs ring-1 ring-primary-500'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        <span>{isChecked ? '☑' : '☐'}</span>
                        <span>Round {r}</span>
                      </button>
                    );
                  })}
                  {selectedCapRounds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCapRounds([])}
                      className="text-[11px] text-primary-600 hover:text-primary-800 underline ml-1 font-medium"
                    >
                      Clear / All Rounds
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Active Chips Bar */}
          <FilterChips
            filters={activeChips}
            onRemove={handleRemoveChip}
            onClearAll={handleResetFilters}
          />
        </div>

        {/* Form Footer Action */}
        <div className="px-5 py-4 bg-gray-50 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-gray-500">
            {activeChips.length > 0
              ? `${activeChips.length} filter${activeChips.length > 1 ? 's' : ''} configured`
              : 'Showing all colleges & courses by default'}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <Button
              type="submit"
              size="lg"
              className="w-full sm:w-auto px-8 bg-primary-600 hover:bg-primary-700 text-white font-semibold flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all"
              isLoading={isSearching}
            >
              <Search className="w-4 h-4" />
              Find Colleges
            </Button>
          </div>
        </div>
      </form>

      {/* STEP 2: Matching College Results */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary-600 text-white text-xs font-bold">
              2
            </span>
            <h2 className="text-base font-bold text-gray-900 tracking-tight">
              {hasCandidateScore ? 'Recommended Colleges' : 'Matching College Results'}
            </h2>
            {hasSearched && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {filteredGroupedRows.length}{' '}
                {hasCandidateScore ? 'recommended' : 'matching'}{' '}
                offering{filteredGroupedRows.length === 1 ? '' : 's'}
              </span>
            )}
            {hasSearched && scoreMode === 'percentile' && studentPercentile && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Score: {Number(studentPercentile).toFixed(2)}% (Cutoff ≤ Score)
              </span>
            )}
            {hasSearched && scoreMode === 'rank' && studentRank && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Rank: #{Number(studentRank).toLocaleString()} (Closing Rank ≥ Candidate Rank)
              </span>
            )}
            {hasSearched && hasCandidateScore && activePanel === 'STATE' && (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
                title="Reserved and female candidates also compete for General/Open merit seats as per CAP rules"
              >
                Includes General Merit (GOPEN{gender === 'ladies' || !gender ? ' / LOPEN' : ''})
              </span>
            )}
            {hasSearched && hasCandidateScore && selectedCapRounds.length > 0 && (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200"
                title="Showing only colleges for which candidate is eligible in the selected round(s)"
              >
                Eligibility: Round {selectedCapRounds.join(', ')} only
              </span>
            )}
          </div>

          {/* Controls: Quick filter, Table/Card toggle, CSV Export */}
          {hasSearched && filteredGroupedRows.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              {/* Quick in-table search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter results..."
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary-500 w-40 sm:w-52"
                />
              </div>

              {/* Sort by dropdown */}
              <div className="flex items-center text-xs text-gray-500 border border-gray-300 rounded-lg bg-white px-2 py-1">
                <ArrowUpDown className="w-3 h-3 mr-1 text-gray-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-transparent text-xs text-gray-700 focus:outline-none"
                >
                  <option value="percentile_desc">Cutoff: Highest Percentile</option>
                  <option value="percentile_asc">Cutoff: Lowest Percentile</option>
                  <option value="merit_asc">Merit Rank: Top to Bottom (1 → N)</option>
                  <option value="merit_desc">Merit Rank: Bottom to Top (N → 1)</option>
                  <option value="college">College Name</option>
                  <option value="course">Course Name</option>
                </select>
              </div>

              {/* Table / Card view toggle */}
              <div className="flex items-center border border-gray-300 rounded-lg bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1 rounded ${viewMode === 'table' ? 'bg-primary-50 text-primary-700' : 'text-gray-400 hover:text-gray-700'}`}
                  title="Table layout"
                >
                  <TableIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`p-1 rounded ${viewMode === 'cards' ? 'bg-primary-50 text-primary-700' : 'text-gray-400 hover:text-gray-700'}`}
                  title="Card layout"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>

              {/* Export button */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
          )}
        </div>

        {/* State 1: Before Searching Initial Prompt */}
        {!hasSearched && (
          <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center shadow-sm">
            <div className="w-12 h-12 rounded-full bg-blue-50 text-primary-600 flex items-center justify-center mx-auto mb-4">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-gray-800">Ready for Candidate Consultation</h3>
            <p className="text-sm text-gray-500 max-w-md mx-auto mt-1 mb-6">
              Configure student preferences in the form above and click <strong>Find Colleges</strong> to evaluate cutoffs across Round 1, Round 2, Round 3, and Round 4.
            </p>
            <Button
              onClick={() => handleFindColleges()}
              className="bg-primary-600 hover:bg-primary-700 text-white"
            >
              <Search className="w-4 h-4 mr-2" />
              Find Colleges Now
            </Button>
          </div>
        )}

        {/* State 2: Loading State */}
        {hasSearched && isSearching && (
          <div className="bg-white border border-gray-200 rounded-xl p-12 text-center shadow-sm">
            <Spinner className="w-8 h-8 text-primary-600 mx-auto mb-3" />
            <h4 className="text-sm font-semibold text-gray-800">Searching Admissions Cutoff Database</h4>
            <p className="text-xs text-gray-500 mt-1">Retrieving matching colleges and round-wise percentiles...</p>
          </div>
        )}

        {/* State 3: Error State */}
        {hasSearched && !isSearching && isError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-red-800 flex items-start gap-4 shadow-sm">
            <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold">Failed to load cutoff data</h4>
              <p className="text-xs text-red-600 mt-1">
                {(error as Error)?.message || 'An unexpected error occurred while querying cutoff records. Please ensure backend service is active.'}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                className="mt-3 bg-white text-red-700 border-red-300 hover:bg-red-50"
              >
                Retry Search
              </Button>
            </div>
          </div>
        )}

        {/* State 4: Empty Results */}
        {hasSearched && !isSearching && !isError && filteredGroupedRows.length === 0 && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center shadow-sm">
            <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
              <HelpCircle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-gray-800">No Matching Colleges Found</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto mt-1 mb-5">
              No college courses in the database matched the selected branch, category, and district combination.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
              >
                Reset All Filters
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setSelectedCourses([]);
                  setSelectedDistricts([]);
                  handleFindColleges();
                }}
                className="bg-primary-600 text-white"
              >
                Broaden Search (All Branches & Districts)
              </Button>
            </div>
          </div>
        )}

        {/* State 5: Table View Results */}
        {hasSearched && !isSearching && !isError && filteredGroupedRows.length > 0 && viewMode === 'table' && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50/75">
                  <tr>
                    <th scope="col" className="px-4 py-3.5 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-1/3">
                      College
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-1/4">
                      Course
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      Category / Quota
                    </th>
                    {[1, 2, 3, 4].map((rNum) => {
                      const isSelected = selectedCapRounds.length === 0 || selectedCapRounds.includes(rNum.toString());
                      return (
                        <th
                          key={rNum}
                          scope="col"
                          className={`px-4 py-3.5 text-right text-xs uppercase tracking-wider transition-colors ${
                            isSelected
                              ? 'bg-primary-50/70 text-primary-950 font-bold border-b-2 border-primary-500'
                              : 'bg-gray-50/40 text-gray-400 font-medium'
                          }`}
                        >
                          <div className="flex items-center justify-end gap-1">
                            {isSelected && selectedCapRounds.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-primary-600 inline-block" />
                            )}
                            <span>Round {rNum}</span>
                          </div>
                          <div className="text-[10px] font-normal normal-case font-mono mt-0.5 opacity-75">
                            {scoreMode === 'rank' ? '#Rank / %' : '% / #Rank'}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white text-sm">
                  {filteredGroupedRows.map((row) => (
                    <tr key={row.key} className="hover:bg-gray-50/80 transition-colors">
                      {/* College Column */}
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-gray-900 leading-snug">
                          {row.collegeName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="font-mono text-xs text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded">
                            {row.collegeCode}
                          </span>
                          <span className="inline-flex items-center text-xs text-gray-500">
                            <MapPin className="w-3 h-3 mr-0.5 text-gray-400" />
                            {row.district}
                          </span>
                          <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded ${
                            row.collegeType.toLowerCase().includes('autonomous')
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}>
                            {row.collegeType}
                          </span>
                        </div>
                      </td>

                      {/* Course Column */}
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-medium text-gray-900 leading-snug">
                          {row.courseName}
                        </div>
                        <div className="font-mono text-[11px] text-gray-400 mt-1">
                          Code: {row.courseCode}
                        </div>
                      </td>

                      {/* Category & Quota */}
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-900">
                            {row.categoryCode}
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-500 mt-1 flex flex-col gap-0.5">
                          <span>
                            Quota: {row.seatSection.replace(/_/g, ' ')}
                          </span>
                          {row.gender && (
                            <span className="capitalize text-gray-400">
                              Gender: {row.gender}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Round 1 – 4 Cells */}
                      {[1, 2, 3, 4].map((rNum) => {
                        const isSelected = selectedCapRounds.length === 0 || selectedCapRounds.includes(rNum.toString());
                        return (
                          <td
                            key={rNum}
                            className={`px-4 py-3.5 align-top text-right transition-colors ${
                              isSelected ? 'bg-primary-50/15' : ''
                            }`}
                          >
                            {renderRoundCell(row.rounds[rNum as 1 | 2 | 3 | 4], rNum)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* State 6: Cards View Results */}
        {hasSearched && !isSearching && !isError && filteredGroupedRows.length > 0 && viewMode === 'cards' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredGroupedRows.map((row) => (
              <div
                key={row.key}
                className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:border-primary-300 transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-900">
                      {row.categoryCode}
                    </span>
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded ${
                      row.collegeType.toLowerCase().includes('autonomous')
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-gray-100 text-gray-700'
                    }`}>
                      {row.collegeType}
                    </span>
                  </div>

                  <h3 className="font-bold text-gray-900 text-base leading-snug">
                    {row.collegeName}
                  </h3>

                  <div className="flex items-center gap-2 text-xs text-gray-500 mt-1 mb-3">
                    <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded">
                      {row.collegeCode}
                    </span>
                    <span>•</span>
                    <span className="flex items-center">
                      <MapPin className="w-3 h-3 mr-0.5 text-gray-400" />
                      {row.district}
                    </span>
                  </div>

                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-100 mb-4">
                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-0.5">
                      Course / Branch
                    </div>
                    <div className="font-medium text-gray-900 text-sm">
                      {row.courseName}
                    </div>
                    <div className="text-[11px] font-mono text-gray-400 mt-0.5">
                      Choice Code: {row.courseCode}
                    </div>
                  </div>
                </div>

                {/* 4-Round Grid */}
                <div className="pt-3 border-t border-gray-100">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                    Round-wise Cutoffs
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[1, 2, 3, 4].map((rNum) => {
                      const isSelected = selectedCapRounds.length === 0 || selectedCapRounds.includes(rNum.toString());
                      return (
                        <div
                          key={rNum}
                          className={`p-2 rounded-lg border transition-all ${
                            isSelected
                              ? 'bg-primary-50/50 border-primary-200 ring-1 ring-primary-300'
                              : 'bg-gray-50/60 border-gray-100 opacity-75'
                          }`}
                        >
                          <div
                            className={`text-[10px] font-bold uppercase ${
                              isSelected ? 'text-primary-900 font-extrabold' : 'text-gray-400 font-normal'
                            }`}
                          >
                            Round {rNum} {isSelected && selectedCapRounds.length > 0 ? '★' : ''}
                          </div>
                          <div className="mt-1">{renderRoundCell(row.rounds[rNum as 1 | 2 | 3 | 4], rNum)}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Results Info & Truncation Warning */}
        {hasSearched && !isSearching && !isError && filteredGroupedRows.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl px-5 py-3.5 shadow-sm">
            <div className="text-xs text-gray-500">
              Showing <span className="font-semibold text-gray-800">{filteredGroupedRows.length}</span> grouped offerings from{' '}
              <span className="font-semibold text-gray-800">{totalInfo.total.toLocaleString()}</span> total cutoff records
            </div>
            {totalInfo.anyTruncated && (
              <div className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Some results are truncated. Use more specific filters (branch, category, district) to see all data.</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CutoffSearchPage;
