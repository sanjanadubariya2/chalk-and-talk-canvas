import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Spinner } from '../components/Spinner';
import { I18nProvider } from '../i18n/I18nProvider';
import { useI18n } from '../i18n/i18n-context';
import { UI_MESSAGES_EN } from '../i18n/messages.en';
import { checkCatalogue, createTranslator, detectLocale, textDirection } from '../i18n/translator';

// TEST FIXTURE ONLY: a stand-in second locale to exercise fallback and right-to-left handling.
// It is not a translation and never ships (A1-T15: other languages wait for decision D2).
const FIXTURE = { 'en-XA': { 'board.pages': '[{count, plural, one {# p} other {# ps}}]' } };
const EN = {
  'board.pages': '{count, plural, one {# page} other {# pages}}',
  'board.hello': 'Hello, {name}',
};

describe('createTranslator', () => {
  it('formats ICU plurals and arguments', () => {
    const { t } = createTranslator({ locale: 'en', catalogues: { en: EN } });
    expect(t('board.pages', { count: 1 })).toBe('1 page');
    expect(t('board.pages', { count: 3 })).toBe('3 pages');
    expect(t('board.hello', { name: 'Ms Rivera' })).toBe('Hello, Ms Rivera');
  });

  it('falls back to English for missing messages, and reports unknown ids once', () => {
    const onMissing = vi.fn();
    const tr = createTranslator({
      locale: 'en-XA',
      catalogues: { en: EN, ...FIXTURE },
      onMissing,
    });
    expect(tr.t('board.pages', { count: 2 })).toBe('[2 ps]');
    expect(tr.t('board.hello', { name: 'A' })).toBe('Hello, A');
    expect(tr.t('nope')).toBe('nope');
    tr.t('nope');
    expect(onMissing).toHaveBeenCalledTimes(1);
    expect(onMissing).toHaveBeenCalledWith('nope', 'en-XA');
    expect(tr.has('board.hello')).toBe(true);
  });

  it('formats messages with element values in order, so translations can move them', () => {
    const tr = createTranslator({ locale: 'en', catalogues: { en: EN } });
    const name = { element: 'strong' };
    expect(tr.parts('board.hello', { name })).toEqual(['Hello, ', name]);
    expect(tr.parts('board.pages', { count: 2 })).toEqual(['2 pages']);
    expect(tr.parts('nope', {})).toEqual(['nope']);
  });
});

describe('locale helpers', () => {
  it('detects the best supported locale, falling back to English', () => {
    expect(detectLocale(['en-GB', 'fr'], ['en'])).toBe('en');
    expect(detectLocale(['hi-IN'], ['en'])).toBe('en');
    expect(detectLocale(['PT-br', 'en'], ['en', 'pt-BR'])).toBe('pt-BR');
    expect(detectLocale(['pt-PT'], ['en', 'pt-BR'])).toBe('pt-BR');
    expect(detectLocale([], ['en'])).toBe('en');
  });

  it('knows right-to-left scripts', () => {
    expect(textDirection('ar')).toBe('rtl');
    expect(textDirection('he-IL')).toBe('rtl');
    expect(textDirection('ur')).toBe('rtl');
    expect(textDirection('en-GB')).toBe('ltr');
    expect(textDirection('hi')).toBe('ltr');
  });

  it('checks catalogues against English and for valid ICU', () => {
    expect(checkCatalogue(UI_MESSAGES_EN, UI_MESSAGES_EN, 'en')).toEqual([]);
    expect(
      checkCatalogue({ extra: 'x', bad: '{count, plural, one {x}' }, { bad: 'y' }, 'en-XA'),
    ).toEqual([
      'en-XA: "extra" is not in the English catalogue',
      expect.stringContaining('en-XA: "bad" is not valid ICU'),
    ]);
  });
});

describe('I18nProvider', () => {
  function Probe() {
    const { locale, dir, t } = useI18n();
    return <p>{`${locale} ${dir} ${t('board.pages', { count: 5 })}`}</p>;
  }

  it('sets lang and dir on the root and gives components the locale', () => {
    const root = document.createElement('div');
    const { rerender } = render(
      <I18nProvider locale="en" catalogues={{ en: EN }} target={root}>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('en ltr 5 pages')).toBeInTheDocument();
    expect(root).toHaveAttribute('lang', 'en');
    expect(root).toHaveAttribute('dir', 'ltr');
    rerender(
      <I18nProvider locale="ar" catalogues={{ en: EN }} target={root}>
        <Probe />
      </I18nProvider>,
    );
    expect(root).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('ar rtl 5 pages')).toBeInTheDocument();
  });

  it('gives @cat/ui components English without a provider', () => {
    render(<Spinner />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });
});
