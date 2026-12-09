export interface ResponsiveMetrics {
  width: number;
  height: number;
  isCompact: boolean;
  isTablet: boolean;
  gridColumns: number;
  gridGap: number;
  gridContainerWidth: number;
  cardWidth: number;
  carouselHeight: number;
  maxContentWidth: number;
  bottomInset: number;
  topInset: number;
}

/**
 * Pure computation of responsive grid columns, card widths, and container sizing from viewport dimensions.
 */
export function computeResponsiveMetrics(
  width: number,
  height: number
): Omit<ResponsiveMetrics, 'bottomInset' | 'topInset'> {
  const safeWidth = Math.max(width || 360, 280);
  const safeHeight = Math.max(height || 640, 480);
  const isCompact = safeWidth < 360;
  const isTablet = safeWidth >= 600;
  const gridColumns = safeWidth >= 840 ? 4 : safeWidth >= 600 ? 3 : 2;
  const gridGap = isCompact ? 8 : 10;
  const gridContainerWidth = isTablet ? Math.min(safeWidth, 880) : safeWidth;
  const cardWidth = Math.floor(
    (gridContainerWidth - gridGap * (gridColumns + 1)) / gridColumns
  );
  const carouselHeight = Math.round(Math.min(Math.max(safeHeight * 0.34, 210), 340));
  const maxContentWidth = isTablet ? 640 : safeWidth;

  return {
    width: safeWidth,
    height: safeHeight,
    isCompact,
    isTablet,
    gridColumns,
    gridGap,
    gridContainerWidth,
    cardWidth,
    carouselHeight,
    maxContentWidth,
  };
}
