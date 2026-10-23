/**
 * وظيفة الملف: تنفيذ جزء constants ضمن حزمة العميل أو التطبيق.
 */
/**
 * Default Siro branding colors and stylings.
 */
export const SiroColors = {
    /** The signature Siro Blue color. */
    primaryBlue: '#0D47A1',

    /** Cyan used for remaining route lines. */
    routeCyan: '#00e5ff',

    /** Gray used for traveled paths or alternatives. */
    softGray: '#BDBDBD',

    /** Semi-transparent gray for polygon fills. */
    fillGray: '#BDBDBD33', // 20% opacity

    /** Red for error or stop states. */
    alertRed: '#ba1a1a',
} as const;
