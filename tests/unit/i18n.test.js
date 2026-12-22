import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, catalogs, sourceMessages, preferredLanguage, translate, loadLanguage, isolateMeasures } from '../../src/i18n.js';

for (const language of Object.keys(LANGUAGES)) await loadLanguage(language);

test('every added language covers the source catalog and preserves interpolation fields', () => {
  const expected = [...new Set(Object.values(sourceMessages))].sort();
  for (const [language, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(), expected, language);
    for (const [key, value] of Object.entries(catalog)) {
      assert.ok(value.trim(), `${language}: ${key}`);
      assert.deepEqual((value.match(/\{\w+\}/g) || []).sort(), (key.match(/\{\w+\}/g) || []).sort(), `${language}: ${key}`);
    }
  }
  assert.deepEqual(Object.keys(LANGUAGES), ['it', 'en', 'ru', 'es', 'ja', 'vi', 'zh-TW', 'zh-CN', 'fr', 'de', 'he', 'ko', 'pl', 'pt-BR', 'tr', 'ar', 'id', 'fa', 'hu', 'uk']);
  assert.deepEqual(Object.keys(catalogs).sort(), Object.keys(LANGUAGES).filter(code => code !== 'it' && code !== 'en').sort());
});

test('saved language wins; browser language variants match; unknown locales use English', () => {
  assert.equal(preferredLanguage('es', ['ru-RU']), 'es');
  assert.equal(preferredLanguage('xx', ['xx-XX', 'ja-JP']), 'ja');
  assert.equal(preferredLanguage('', ['ru-RU']), 'ru');
  assert.equal(preferredLanguage('', ['es-MX']), 'es');
  assert.equal(preferredLanguage('', ['it-IT']), 'it');
  assert.equal(preferredLanguage('', ['de-DE']), 'de');
  assert.equal(preferredLanguage('', ['sv-SE']), 'en');
  for (const [locale, code] of [['zh-TW', 'zh-TW'], ['zh-HK', 'zh-TW'], ['zh-Hant', 'zh-TW'], ['zh-CN', 'zh-CN'], ['zh-SG', 'zh-CN'], ['zh', 'zh-CN'], ['pt-PT', 'pt-BR'], ['pt', 'pt-BR'], ['iw-IL', 'he'], ['in-ID', 'id'], ['uk-UA', 'uk']]) assert.equal(preferredLanguage('', [locale]), code, locale);
});

test('dynamic counts, delays, palette slots and hardware codes keep their values', () => {
  assert.equal(translate('4 tasti selezionati', 'es'), '4 teclas seleccionadas');
  assert.equal(translate('12 eventi · 530 ms', 'ja'), '12イベント・530 ms');
  assert.equal(translate('Funzione 4, fase 7', 'ru'), 'Действие 4, фаза 7');
  assert.equal(translate('Onde · 1', 'es'), 'Ondas · 1');
  assert.equal(translate('Funzione attuale: F5 (codice 62)', 'ja'), '現在の機能：F5（コード62）');
  assert.equal(translate('Backup non valido: Formato di backup non valido.', 'es'), 'Copia de seguridad no válida: Formato de copia de seguridad no válido.');
});

test('translated button labels can be restored by an async action and translated again', () => {
  assert.equal(translate(translate('Salva mappatura', 'ru'), 'es'), 'Guardar asignación');
  assert.equal(translate(translate('Salva mappatura', 'ja'), 'it'), 'Salva mappatura');
  assert.equal(translate('WIN 60 HE MAX 1CA2:1902', 'ja'), 'WIN 60 HE MAX 1CA2:1902');
  assert.equal(translate('  RGB salvati e verificati  ', 'es'), '  RGB guardado y verificado  ');
});

test('composed hardware errors are translated in every language', () => {
  const source = 'Lettura RGB: la tastiera non ha confermato il comando';
  for (const code of Object.keys(LANGUAGES).filter(code => code !== 'it')) {
    assert.doesNotMatch(translate(source, code), /tastiera|Lettura/, code);
  }
});

test('measurements stay left-to-right inside right-to-left text', () => {
  assert.equal(isolateMeasures('0.30 / 0.30 mm · 8000 Hz'), '\u20660.30 / 0.30 mm\u2069 · \u20668000 Hz\u2069');
  assert.equal(isolateMeasures('WIN60 HE'), 'WIN60 HE');
});
