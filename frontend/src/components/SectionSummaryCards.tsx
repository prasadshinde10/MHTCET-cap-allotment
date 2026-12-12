import React from 'react';
import { Building2, GraduationCap } from 'lucide-react';
import { StatsCard } from './StatsCard';

interface SectionSummaryCardsProps {
  institutesCount?: number;
  coursesCount?: number;
  institutesLabel?: string;
  coursesLabel?: string;
  institutesSubtitle?: string;
  coursesSubtitle?: string;
  accentColor?: 'indigo' | 'teal' | 'amber' | 'emerald' | 'blue' | 'sky';
  isLoading?: boolean;
  className?: string;
}

const ACCENT_CLASSES = {
  indigo: {
    instIconColor: 'text-indigo-600',
    instIconBg: 'bg-indigo-50',
    crsIconColor: 'text-violet-600',
    crsIconBg: 'bg-violet-50',
  },
  teal: {
    instIconColor: 'text-teal-600',
    instIconBg: 'bg-teal-50',
    crsIconColor: 'text-emerald-600',
    crsIconBg: 'bg-emerald-50',
  },
  amber: {
    instIconColor: 'text-amber-600',
    instIconBg: 'bg-amber-50',
    crsIconColor: 'text-orange-600',
    crsIconBg: 'bg-orange-50',
  },
  emerald: {
    instIconColor: 'text-emerald-600',
    instIconBg: 'bg-emerald-50',
    crsIconColor: 'text-teal-600',
    crsIconBg: 'bg-teal-50',
  },
  blue: {
    instIconColor: 'text-blue-600',
    instIconBg: 'bg-blue-50',
    crsIconColor: 'text-indigo-600',
    crsIconBg: 'bg-indigo-50',
  },
  sky: {
    instIconColor: 'text-sky-600',
    instIconBg: 'bg-sky-50',
    crsIconColor: 'text-blue-600',
    crsIconBg: 'bg-blue-50',
  },
};

export const SectionSummaryCards: React.FC<SectionSummaryCardsProps> = ({
  institutesCount,
  coursesCount,
  institutesLabel = 'Participating Institutes',
  coursesLabel = 'Number of Courses',
  institutesSubtitle,
  coursesSubtitle,
  accentColor = 'blue',
  isLoading = false,
  className = '',
}) => {
  const palette = ACCENT_CLASSES[accentColor] || ACCENT_CLASSES.blue;
  const formatVal = (val?: number) =>
    isLoading || val === undefined ? '—' : val.toLocaleString();

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${className}`}>
      <StatsCard
        title={institutesLabel}
        value={formatVal(institutesCount)}
        icon={Building2}
        iconColor={palette.instIconColor}
        iconBg={palette.instIconBg}
        subtitle={institutesSubtitle}
      />
      <StatsCard
        title={coursesLabel}
        value={formatVal(coursesCount)}
        icon={GraduationCap}
        iconColor={palette.crsIconColor}
        iconBg={palette.crsIconBg}
        subtitle={coursesSubtitle}
      />
    </div>
  );
};

export default SectionSummaryCards;
