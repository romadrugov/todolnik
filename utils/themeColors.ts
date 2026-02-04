/**
 * Material You 3 Theme Color Utilities
 * Helper functions to get theme colors from CSS variables for use in JavaScript
 */

/**
 * Get a CSS variable value from :root
 */
const getCSSVariable = (variableName: string): string => {
  if (typeof window === 'undefined') {
    return '';
  }
  return getComputedStyle(document.documentElement).getPropertyValue(variableName).trim();
};

/**
 * Get a theme color by name (uses CSS variables)
 */
export const getThemeColor = (colorName: string): string => {
  return getCSSVariable(`--color-${colorName}`);
};

/**
 * Get primary container color (for active states)
 */
export const getPrimaryContainerColor = (): string => {
  return getThemeColor('primary-container') || '#EADDFF';
};

/**
 * Get surface variant color with optional opacity (for inactive states)
 */
export const getSurfaceVariantColor = (opacity: number = 1): string => {
  const baseColor = getThemeColor('surface-variant') || '#E7E0EC';
  
  if (opacity === 1) {
    return baseColor;
  }
  
  // Convert hex to rgba if opacity is not 1
  if (baseColor.startsWith('#')) {
    const hex = baseColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
  
  // If already rgba, extract and modify
  const rgbaMatch = baseColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${opacity})`;
  }
  
  return baseColor;
};

/**
 * Check if dark theme is active
 */
export const isDarkTheme = (): boolean => {
  if (typeof document === 'undefined') {
    return false;
  }
  return document.documentElement.classList.contains('dark');
};

/**
 * Get active button background color (primary-container when active)
 */
export const getActiveButtonColor = (): string => {
  return getPrimaryContainerColor();
};

/**
 * Get inactive button background color (surface-variant with 0.4 opacity)
 */
export const getInactiveButtonColor = (): string => {
  return getSurfaceVariantColor(0.4);
};

