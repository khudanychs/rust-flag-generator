# Historické znaky v hodnoticích devítkách Rate Flags

## @worker-1 · Šest lokálních SVG a jejich původ

- `src/flags/symbols/historic.ts`
- `src/flags/symbols.ts`
- `src/flags/generate-v3.ts`
- `src/flags/v4/compositions.ts`
- `ASSET_CREDITS.md`
- `tests/flags-compat.test.ts`
- `tests/flags-v4-compositions.test.ts`

```ts
type HistoricMotifId = 'millrind' | 'cinquefoil' | 'chess-rook' | 'gothic-quatrefoil' | 'plowshare' | 'bar-knot';
declare const historicMotifs: Readonly<Record<HistoricMotifId, CatalogEntry>>;
declare const legacyMotifIds: readonly SymbolId[];
```

- První tři figury zpracuj podle konkrétních volných předloh. Uchovej otvor mezi rameny mlýnského železa, pět samostatně čitelných lístků a dvoucípou hlavu šachové věže. [Mlýnské železo](https://freesvg.org/mill-rind2) · [Pětilist](https://freesvg.org/floral-shape) · [Šachová věž](https://commons.wikimedia.org/wiki/File:Heraldic_chess_rook.svg)
- Čtyřlist sjednoť do jednoho silného obrysu, radlici převeď na plnou siluetu a u uzlu zachovej průchody mezi pásy. Pro všech šest ulož lokální jednobarevné cesty, těsný viewBox, vhodné sloty a dolož autora, licenci konkrétního souboru a úpravy. [Gotický čtyřlist](https://commons.wikimedia.org/wiki/File:Quatrefoil-Architectural-alternate.svg) · [Radlice](https://commons.wikimedia.org/wiki/File:Coa_Illustration_Elements_Tool_Plowshare.svg) · [Pletený uzel](https://commons.wikimedia.org/wiki/File:Bar-knot-basic-decorative.svg)
- Všech šest registruj pro vykreslení a rozpoznání rodiny znaku. V3 a v4 dnes losují z klíčů celého katalogu; ponech jim původních 124 ID ve stejném pořadí a ověř proti stávajícím otiskům.

## @worker-2 · Umístění a reprodukovatelný seed

- `src/flags/seed.ts`
- `src/flags/generate-v7.ts`
- `src/flags/generate-v6.ts`
- `src/flags/v6/geometry.ts`
- `src/flags/batch.ts`
- `src/app/useFlagWorker.ts`
- `tests/flags-historic.test.ts`

```ts
type V7Seed = Readonly<{ version: 'v7'; value: string }>;
declare function generateHistoricFlag(seed: V7Seed, size: FlagSize): Promise<V4Design>;
```

- Použij konstrukci, paletu a kontroly v6. Znak vybírej podle použitelné šířky a výšky místa. Pětilist usaď i na menší průsečík, železo a věž do vyššího pole, čtyřlist do středu, radlice do prostorného pole a uzel do širokého pruhu. Ověř prostor po započtení okrajů, původní proporce a kontrast znaku alespoň 3:1 vůči podkladu.
- Nový prefix používej pro historické kandidáty nabízené v hodnocení. Seed jednoznačně určuje celou vlajku včetně motivu; stejný výběr se vrátí přes Apply, samostatnou kartu v dávce, SVG i PNG. Výběr motivu zůstává reprodukovatelný při změně rozměrů.
- Běžné spuštění a náhodné Generate dál vybírají v6. Zachovej přesný výstup v1–v6 včetně uložených devítek. Při nevhodném slotu zkus další konstrukci v omezeném rozpočtu; prověř také rezervu a krajní poměry stran.

## @worker-3 · Výběr do mřížky a uložení hlasů

- `src/flags/preferences/review.ts`
- `src/app/review-store.ts`
- `tests/flag-review.test.ts`
- `tests/flag-preference-export.test.ts`
- `AGENTS.md`

```ts
declare function drawReviewRound(session: ReviewSession, signal: AbortSignal, options?: DrawReviewRoundOptions): Promise<ReviewRound>;
declare function verifyDraftRound(round: ReviewRound, signal?: AbortSignal): Promise<VerifyDraftRoundResult>;
```

- V každé nové běžné devítce cíli na 1–2 historické vlajky v existujících pozicích s jedním motivem. Střídej dosud málo zobrazené figury podle počtu zobrazení, promíchej pořadí a zachovej tři geometrické, tři s jediným motivem, tři volné i dosavadní kontroly podobnosti. Při nedostatku vhodných kandidátů doplň kolo běžnými kartami.
- Uživatel stále vybírá celé vlajky přes Save picks nebo Keep none. K vyhodnocení ukládej skutečný seed, ID motivu, příznaky a otisk právě zobrazeného SVG. Z hlasu pro celou vlajku nevyvozuj samostatnou známku pro její znak.
- Stará relace pokračuje od svých potvrzených hlasů a otevřené devítky. Otestuj obnovení historické karty se stejným SVG a výběrem, prázdné kolo, smíšený export a jeho načtení existujícím analyzátorem. Zdokumentuj rozsah změny v AGENTS.md.

## @worker-4 · Vizuální přejímka skutečných devítek

- `tests/flag-review-historic.spec.ts`

```ts
declare function inspectHistoricReview(page: Page, roundCount: number): Promise<Readonly<{
  shown: Readonly<Record<HistoricMotifId, number>>; sheets: readonly string[];
}>>;
```

- V jednom běhu Chromium projdi 30 reprodukovatelných devítek skutečným výběrem Rate Flags. Vypiš četnosti po znacích, počet kol s 0/1/2 historickými kartami a ověř dosažitelnost všech šesti, jedinečnost znaku v kole i promíchání s běžnými kartami.
- Zachyť celé mřížky obsahující všech šest figur. Otevři je ve velikosti karty a zkontroluj znak při 32 px na světlém i tmavém poli. Mlýnskému železu musí zůstat otevřený střed, pětilistu mezery mezi lístky a uzlu čitelné křížení. Selhání oprav v siluetě nebo v podmínkách pro slot.
- Přes skutečné UI vyber historickou kartu, obnov stránku a potvrď kolo. Porovnej kresbu obnovené karty s plochým SVG ze stejného seedu přes Apply. K výsledku přilož snímky a konkrétní seedy pro opakování.
