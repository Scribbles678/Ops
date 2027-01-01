/**
 * Black or white label text: whichever measurably has more contrast on this colour.
 *
 * The board used to use the NTSC luma formula (0.299/0.587/0.114) over raw sRGB with a
 * hard 0.5 cutoff, which is not WCAG relative luminance and picked wrong: X4
 * (#3B82F6) got white at 3.68:1, below the 4.5:1 floor, where black gives 5.71:1.
 * Comparing the two real ratios has no threshold to sit near, and stays correct for
 * whatever colour someone picks for a job.
 */
const relativeLuminance = (hex: string): number => {
  const channel = (i: number) => {
    const c = parseInt(hex.replace('#', '').slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

export const textColorOn = (hex: string): string => {
  const l = relativeLuminance(hex)
  if (Number.isNaN(l)) return '#ffffff'
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#ffffff'
}
