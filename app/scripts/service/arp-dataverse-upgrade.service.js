'use strict';

define([
    'angular'
], function (angular) {
    angular.module('cedar.templateEditor.service.arpDataverseUpgradeService', [])
        .service('arpDataverseUpgradeService', arpDataverseUpgradeService);

    arpDataverseUpgradeService.$inject = ['arpService', 'arpMdbMergeService', 'UrlService', 'HttpBuilderService',
        'AuthorizedBackendService', 'UIMessageService', 'CedarUser', 'CONST'];

    // Walks a CEDAR folder through a list of Dataverse versions.
    // For every version it archives and drafts the folder, merges the changes of the official
    // metadata blocks into the drafts, adds the missing Hungarian texts of the Dataverse language pack,
    // validates the changed templates and publishes the folder.
    //
    // The functions reject with an error that has a messageKey (and messageParams) when this service
    // found the problem. Errors of backend calls are shown by arpService and passed on as they are.
    function arpDataverseUpgradeService(arpService, merge, UrlService, HttpBuilderService,
                                        AuthorizedBackendService, UIMessageService, CedarUser, CONST) {

        const BATCH_SIZE = 10;
        const officialBlocks = {};  // tag -> promise of {block name: TSV text}
        const convertedBlocks = {}; // tag/block name -> promise of the block as a CEDAR template

        // The ISO 639-2 language codes, bibliographic and terminology, from
        // https://www.loc.gov/standards/iso639-2/ISO-639-2_utf-8.txt
        // The official citation block lists every ISO 639-3 language (about 7,900). ARP only offers these.
        const ISO_639_2 = new Set((
            'aar abk ace ach ada ady afa afh afr ain aka akk alb ale alg alt amh ang anp apa ara arc arg arm ' +
            'arn arp art arw asm ast ath aus ava ave awa aym aze bad bai bak bal bam ban baq bas bat bej bel ' +
            'bem ben ber bho bih bik bin bis bla bnt bod bos bra bre btk bua bug bul bur byn cad cai car cat ' +
            'cau ceb cel ces cha chb che chg chi chk chm chn cho chp chr chu chv chy cmc cnr cop cor cos cpe ' +
            'cpf cpp cre crh crp csb cus cym cze dak dan dar day del den deu dgr din div doi dra dsb dua dum ' +
            'dut dyu dzo efi egy eka ell elx eng enm epo est eus ewe ewo fan fao fas fat fij fil fin fiu fon ' +
            'fra fre frm fro frr frs fry ful fur gaa gay gba gem geo ger gez gil gla gle glg glv gmh goh gon ' +
            'gor got grb grc gre grn gsw guj gwi hai hat hau haw heb her hil him hin hit hmn hmo hrv hsb hun ' +
            'hup hye iba ibo ice ido iii ijo iku ile ilo ina inc ind ine inh ipk ira iro isl ita jav jbo jpn ' +
            'jpr jrb kaa kab kac kal kam kan kar kas kat kau kaw kaz kbd kha khi khm kho kik kin kir kmb kok ' +
            'kom kon kor kos kpe krc krl kro kru kua kum kur kut lad lah lam lao lat lav lez lim lin lit lol ' +
            'loz ltz lua lub lug lui lun luo lus mac mad mag mah mai mak mal man mao map mar mas may mdf mdr ' +
            'men mga mic min mis mkd mkh mlg mlt mnc mni mno moh mon mos mri msa mul mun mus mwl mwr mya myn ' +
            'myv nah nai nap nau nav nbl nde ndo nds nep new nia nic niu nld nno nob nog non nor nqo nso nub ' +
            'nwc nya nym nyn nyo nzi oci oji ori orm osa oss ota oto paa pag pal pam pan pap pau peo per phi ' +
            'phn pli pol pon por pra pro pus que raj rap rar roa roh rom ron rum run rup rus sad sag sah sai ' +
            'sal sam san sas sat scn sco sel sem sga sgn shn sid sin sio sit sla slk slo slv sma sme smi smj ' +
            'smn smo sms sna snd snk sog som son sot spa sqi srd srn srp srr ssa ssw suk sun sus sux swa swe ' +
            'syc syr tah tai tam tat tel tem ter tet tgk tgl tha tib tig tir tiv tkl tlh tli tmh tog ton tpi ' +
            'tsi tsn tso tuk tum tup tur tut tvl twi tyv udm uga uig ukr umb und urd uzb vai ven vie vol vot ' +
            'wak wal war was wel wen wln wol xal xho yao yap yid yor ypk zap zbl zen zgh zha zho znd zul zun ' +
            'zxx zza'
        ).split(' '));
        // The individual languages of some macrolanguages that ARP offers too, by ISO 639-3 code.
        // Source: tests/node/fixtures/arp-upgrade/shortlist.tsv (keep the two the same).
        // Most of them are values of the official citation block. ARP adds the ones that are not
        // (vro, src, hnm, luh, sjc) itself, with these names.
        const ISO_639_3_SHORTLIST = {
            // Arabic (ara)
            aao: 'Algerian Saharan Arabic',
            abh: 'Tajiki Arabic',
            abv: 'Baharna Arabic',
            acm: 'Mesopotamian Arabic',
            acq: 'Ta\'izzi-Adeni Arabic',
            acw: 'Hijazi Arabic',
            acx: 'Omani Arabic',
            acy: 'Cypriot Arabic',
            adf: 'Dhofari Arabic',
            aeb: 'Tunisian Arabic',
            aec: 'Saidi Arabic',
            afb: 'Gulf Arabic',
            apc: 'Levantine Arabic',
            apd: 'Sudanese Arabic',
            arb: 'Standard Arabic',
            arq: 'Algerian Arabic',
            ars: 'Najdi Arabic',
            ary: 'Moroccan Arabic',
            arz: 'Egyptian Arabic',
            auz: 'Uzbeki Arabic',
            avl: 'Eastern Egyptian Bedawi Arabic',
            ayh: 'Hadrami Arabic',
            ayl: 'Libyan Arabic',
            ayn: 'Sanaani Arabic',
            ayp: 'North Mesopotamian Arabic',
            pga: 'Sudanese Creole Arabic',
            shu: 'Chadian Arabic',
            ssh: 'Shihhi Arabic',
            // Azerbaijani (aze)
            azb: 'South Azerbaijani',
            azj: 'North Azerbaijani',
            // Buriat (bua)
            bxm: 'Mongolia Buriat',
            bxr: 'Russia Buriat',
            bxu: 'China Buriat',
            // Mari (Russia) (chm)
            mhr: 'Eastern Mari',
            mrj: 'Western Mari',
            // Estonian (est)
            ekk: 'Standard Estonian',
            vro: 'Võro',
            // Persian (fas)
            pes: 'Iranian Persian',
            prs: 'Dari',
            // Judeo-Arabic (jrb)
            aju: 'Judeo-Moroccan Arabic',
            jye: 'Judeo-Yemeni Arabic',
            yhd: 'Judeo-Iraqi Arabic',
            yud: 'Judeo-Tripolitanian Arabic',
            // Kurdish (kur)
            ckb: 'Central Kurdish',
            kmr: 'Northern Kurdish',
            sdh: 'Southern Kurdish',
            // Latvian (lav)
            ltg: 'Latgalian',
            lvs: 'Standard Latvian',
            // Mongolian (mon)
            khk: 'Halh Mongolian',
            mvf: 'Peripheral Mongolian',
            // Malay (macrolanguage) (msa)
            bjn: 'Banjar',
            btj: 'Bacanese Malay',
            bve: 'Berau Malay',
            bvu: 'Bukit Malay',
            coa: 'Cocos Islands Malay',
            dup: 'Duano',
            hji: 'Haji',
            jak: 'Jakun',
            jax: 'Jambi Malay',
            kvb: 'Kubu',
            kvr: 'Kerinci',
            kxd: 'Brunei',
            lce: 'Loncong',
            lcf: 'Lubu',
            liw: 'Col',
            max: 'North Moluccan Malay',
            meo: 'Kedah Malay',
            mfa: 'Pattani Malay',
            mfb: 'Bangka',
            mqg: 'Kota Bangun Kutai Malay',
            msi: 'Sabah Malay',
            mui: 'Musi',
            orn: 'Orang Kanaq',
            ors: 'Orang Seletar',
            pel: 'Pekal',
            pse: 'Central Malay',
            tmw: 'Temuan',
            urk: 'Urak Lawoi\'',
            vkk: 'Kaur',
            vkt: 'Tenggarong Kutai Malay',
            xmm: 'Manado Malay',
            zlm: 'Malay (individual language)',
            zmi: 'Negeri Sembilan Malay',
            zsm: 'Standard Malay',
            // Nepali (macrolanguage) (nep)
            dty: 'Dotyali',
            npi: 'Nepali (individual language)',
            // Romany (rom)
            rmc: 'Carpathian Romani',
            rmf: 'Kalo Finnish Romani',
            rml: 'Baltic Romani',
            rmn: 'Balkan Romani',
            rmo: 'Sinte Romani',
            rmw: 'Welsh Romani',
            rmy: 'Vlax Romani',
            // Sanskrit (san)
            cls: 'Classical Sanskrit',
            vsn: 'Vedic Sanskrit',
            // Albanian (sqi)
            aae: 'Arbëreshë Albanian',
            aat: 'Arvanitika Albanian',
            aln: 'Gheg Albanian',
            als: 'Tosk Albanian',
            // Sardinian (srd)
            sdc: 'Sassarese Sardinian',
            sdn: 'Gallurese Sardinian',
            src: 'Logudorese Sardinian',
            sro: 'Campidanese Sardinian',
            // Swahili (macrolanguage) (swa)
            swc: 'Congo Swahili',
            swh: 'Swahili (individual language)',
            // Syriac (syr)
            aii: 'Assyrian Neo-Aramaic',
            cld: 'Chaldean Neo-Aramaic',
            // Uzbek (uzb)
            uzn: 'Northern Uzbek',
            uzs: 'Southern Uzbek',
            // Yiddish (yid)
            ydd: 'Eastern Yiddish',
            yih: 'Western Yiddish',
            // Chinese (zho)
            cdo: 'Min Dong Chinese',
            cjy: 'Jinyu Chinese',
            cmn: 'Mandarin Chinese',
            cnp: 'Northern Ping Chinese',
            cpx: 'Pu-Xian Chinese',
            csp: 'Southern Ping Chinese',
            czh: 'Huizhou Chinese',
            czo: 'Min Zhong Chinese',
            gan: 'Gan Chinese',
            hak: 'Hakka Chinese',
            hnm: 'Hainanese',
            hsn: 'Xiang Chinese',
            luh: 'Leizhou Chinese',
            lzh: 'Literary Chinese',
            mnp: 'Min Bei Chinese',
            nan: 'Min Nan Chinese',
            sjc: 'Shaojiang Chinese',
            wuu: 'Wu Chinese',
            yue: 'Yue Chinese',
            // Zaza (zza)
            diq: 'Dimli (individual language)',
            kiu: 'Kirmanjki (individual language)'
        };
        // Controlled vocabularies ARP shortens: block -> field -> {codes: the identifiers ARP keeps,
        // extra: {code: label} values ARP offers even where the official block has no value with that identifier}.
        // Values without an identifier, like "Not applicable", are always kept.
        const RESTRICTED_VOCABULARIES = {
            citation: {
                language: {
                    codes: new Set(Array.from(ISO_639_2).concat(Object.keys(ISO_639_3_SHORTLIST))),
                    extra: ISO_639_3_SHORTLIST
                }
            }
        };

        return {
            inspectStart: inspectStart,
            startOf: startOf,
            preview: preview,
            run: run,
            restrictOfficialTsv: restrictOfficialTsv,
            restrictedValues: restrictedValues
        };

        // ---------- small helpers ----------

        function upgradeError(key, params) {
            const error = new Error(key);
            error.messageKey = 'ARP.dataverseUpgrade.error.' + key;
            error.messageParams = params || {};
            return error;
        }

        function copy(value) {
            return JSON.parse(JSON.stringify(value));
        }

        // Runs the task for every item, a few at a time
        async function forEachBatch(items, task) {
            for (let start = 0; start < items.length; start += BATCH_SIZE) {
                await Promise.all(items.slice(start, start + BATCH_SIZE).map(task));
            }
        }

        // Loads a value once. A failed load is not remembered.
        function cached(cache, key, load) {
            if (!cache[key]) {
                cache[key] = load().catch(function (error) {
                    delete cache[key];
                    throw error;
                });
            }
            return cache[key];
        }

        // ---------- versions ----------

        // "6.10", "v6.10" and "6.10.0" all mean [6, 10, 0]
        function parseVersion(text) {
            const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(text || '').trim());
            if (!match) {
                throw upgradeError('invalidVersion', {version: text});
            }
            return [Number(match[1]), Number(match[2]), Number(match[3] || 0)];
        }

        // The current version followed by the target versions. Each one must be newer than the one before.
        function parseVersions(currentVersion, targetVersions) {
            const versions = [currentVersion].concat(targetVersions).map(parseVersion);
            if (versions.length < 2) {
                throw upgradeError('noTargets');
            }
            versions.forEach(function (version, index) {
                if (index > 0 && versionNumber(version) <= versionNumber(versions[index - 1])) {
                    throw upgradeError('notAscending', {version: toPavVersion(version)});
                }
            });
            return versions;
        }

        function versionNumber(parts) {
            return parts[0] * 1000000 + parts[1] * 1000 + parts[2];
        }

        // CEDAR only takes versions with three parts: "6.10.0"
        function toPavVersion(parts) {
            return parts.join('.');
        }

        // The Dataverse release tag: "v6.10", "v6.12.1"
        function toTag(parts) {
            return 'v' + parts[0] + '.' + parts[1] + (parts[2] ? '.' + parts[2] : '');
        }

        // ---------- the official metadata blocks ----------

        // All official metadata block TSVs of a Dataverse release, by block name.
        // Plain fetch is used, so the CEDAR token is not sent to GitHub.
        function loadOfficialBlocks(tag) {
            return cached(officialBlocks, tag, async function () {
                const listing = await fetchOfficial(UrlService.dataverseMdbListUrl(tag), tag);
                const files = (await listing.json()).filter(function (file) {
                    return file.type === 'file' && /\.tsv$/.test(file.name);
                });
                const blocks = {};
                await Promise.all(files.map(async function (file) {
                    const response = await fetchOfficial(UrlService.dataverseMdbBaseUrl(tag) + '/' + file.name, tag);
                    const tsv = await response.text();
                    const name = blockNameOf(tsv);
                    if (name) {
                        blocks[name] = restrictOfficialTsv(name, tsv);
                    }
                }));
                return blocks;
            });
        }

        async function fetchOfficial(url, tag) {
            const response = await fetch(url).catch(function () {
                return {ok: false, status: 0};
            });
            if (!response.ok) {
                throw upgradeError('officialLoad', {tag: tag, status: response.status});
            }
            return response;
        }

        // The block name is the second column of the row below the "#metadataBlock" header
        function blockNameOf(tsv) {
            const lines = tsv.split(/\r?\n/);
            const header = lines.findIndex(function (line) {
                return line.indexOf('#metadataBlock') === 0;
            });
            const row = header < 0 ? null : lines[header + 1];
            return row ? row.split('\t')[1] : null;
        }

        // The lines of the TSV that visit keeps. visit gets each row of the "#controlledVocabulary" section
        // as {field, value, identifier}. All other lines are kept.
        function vocabularyRows(tsv, visit) {
            let inVocabulary = false;
            return tsv.split('\n').filter(function (line) {
                const cells = line.replace(/\r$/, '').split('\t');
                if (cells[0].indexOf('#') === 0) {
                    inVocabulary = cells[0] === '#controlledVocabulary';
                    return true;
                }
                return !inVocabulary || visit({field: cells[1], value: cells[2], identifier: cells[3]});
            });
        }

        // The official TSV as ARP offers it (see RESTRICTED_VOCABULARIES): without the vocabulary values ARP
        // does not offer, and with the extra values ARP adds where the block has no value with that identifier.
        // Running it again on its own result changes nothing.
        function restrictOfficialTsv(block, tsv) {
            const restricted = RESTRICTED_VOCABULARIES[block];
            if (!restricted) {
                return tsv;
            }
            const lines = vocabularyRows(tsv, function (row) {
                const allowed = restricted[row.field];
                return !allowed || !row.identifier || allowed.codes.has(row.identifier);
            });
            Object.keys(restricted).forEach(function (field) {
                addExtraRows(lines, field, restricted[field].extra || {});
            });
            return lines.join('\n');
        }

        // Adds a vocabulary row for every extra {code: label} that is not an identifier of the field yet.
        // A new row goes where its label sorts among the values with an identifier, and the display order
        // of the field's values is numbered again, so the converted template has them in that order.
        function addExtraRows(lines, field, extra) {
            const rowsOf = function () {
                const rows = [];
                let inVocabulary = false;
                lines.forEach(function (line, index) {
                    const cells = line.replace(/\r$/, '').split('\t');
                    if (cells[0].indexOf('#') === 0) {
                        inVocabulary = cells[0] === '#controlledVocabulary';
                    } else if (inVocabulary && cells[1] === field) {
                        rows.push({index: index, value: cells[2], identifier: cells[3]});
                    }
                });
                return rows;
            };
            const rows = rowsOf();
            if (rows.length === 0) {
                return;
            }
            const identifiers = new Set(rows.map(function (row) {
                return row.identifier;
            }));
            const missing = Object.keys(extra).filter(function (code) {
                return !identifiers.has(code);
            });
            if (missing.length === 0) {
                return;
            }
            const lineEnd = /\r$/.test(lines[rows[0].index]) ? '\r' : '';
            missing.forEach(function (code) {
                const label = extra[code];
                const current = rowsOf();
                const next = current.find(function (row) {
                    return row.identifier && row.value > label;
                });
                const last = current.filter(function (row) {
                    return row.identifier;
                }).pop();
                const at = next ? next.index : (last ? last.index + 1 : current[current.length - 1].index + 1);
                lines.splice(at, 0, ['', field, label, code, ''].join('\t') + lineEnd);
            });
            let order = Number(lines[rows[0].index].replace(/\r$/, '').split('\t')[4]) || 0;
            rowsOf().forEach(function (row) {
                const end = /\r$/.test(lines[row.index]) ? '\r' : '';
                const cells = lines[row.index].replace(/\r$/, '').split('\t');
                cells[4] = String(order++);
                lines[row.index] = cells.join('\t') + end;
            });
        }

        // The values ARP offers for each restricted field of the block: {field name: [labels]}
        function restrictedValues(block, tsv) {
            const restricted = RESTRICTED_VOCABULARIES[block] || {};
            const values = {};
            Object.keys(restricted).forEach(function (field) {
                values[field] = [];
            });
            vocabularyRows(restrictOfficialTsv(block, tsv), function (row) {
                if (values[row.field]) {
                    values[row.field].push(row.value);
                }
                return true;
            });
            return values;
        }

        // Dataverse turns the TSV into a CEDAR template. This keeps the TSV to CEDAR mapping in one place.
        function convert(tag, block, tsv) {
            return cached(convertedBlocks, tag + '/' + block, function () {
                const request = HttpBuilderService.post(UrlService.arpConvertTsvToCedarTemplate(), tsv);
                request.headers = {'Content-Type': 'text/tab-separated-values'};
                return new Promise(function (resolve, reject) {
                    AuthorizedBackendService.doCall(request, function (response) {
                        resolve(response.data);
                    }, function () {
                        reject(upgradeError('convert', {block: block, tag: tag}));
                    });
                });
            });
        }

        // Dataverse adds the Hungarian texts of the language pack of the block wherever the resource has none.
        // Resolves to {resource, added}.
        function addHunTranslations(json, block) {
            const request = HttpBuilderService.post(UrlService.arpAddHunTranslations(block), json);
            return new Promise(function (resolve, reject) {
                AuthorizedBackendService.doCall(request, function (response) {
                    resolve(response.data);
                }, function () {
                    reject(upgradeError('translate', {name: json['schema:name']}));
                });
            });
        }

        // ---------- the resources of the folder ----------

        // Every template, element and field below the folder.
        // An entry knows its folder and all the folders above it, up to the starting folder.
        async function listTree(folderId, parentFolderIds) {
            const folderIds = (parentFolderIds || []).concat(folderId);
            const contents = await arpService.getAllFolderContents(folderId, arpService.arpResourceTypes());
            let entries = [];
            for (const resource of contents) {
                if (resource.resourceType === CONST.resourceType.FOLDER) {
                    entries = entries.concat(await listTree(resource['@id'], folderIds));
                } else {
                    entries.push({resource: resource, folderId: folderId, folderIds: folderIds, json: null, changed: false});
                }
            }
            return entries;
        }

        function isTemplate(entry) {
            return entry.resource.resourceType === CONST.resourceType.TEMPLATE;
        }

        function isPublished(entry) {
            return entry.resource['bibo:status'] === 'bibo:published';
        }

        async function loadJson(entry) {
            if (!entry.json) {
                entry.json = await arpService.getResourceContentById(entry.resource['@id'], entry.resource.resourceType);
            }
        }

        // CEDAR drops schema:identifier when it copies a resource, and "ARP Archive and Draft" makes its
        // drafts by copying. Dataverse needs the identifier (it is the metadata block name), so it is
        // taken back from the archived resource the draft was copied from.
        async function restoreIdentifier(entry, save) {
            const json = entry.json;
            if (json['schema:identifier'] || !json['pav:derivedFrom']) {
                return;
            }
            const original = await arpService.getResourceContentById(json['pav:derivedFrom'], entry.resource.resourceType);
            if (!original['schema:identifier']) {
                return;
            }
            json['schema:identifier'] = original['schema:identifier'];
            if (save) {
                await saveEntry(entry);
            }
        }

        function saveEntry(entry) {
            return arpService.updateResource(entry.json['@id'], entry.json, 'ARP.dataverseUpgrade.error.save');
        }

        // ---------- applying one version step ----------

        // Applies the official changes between two Dataverse versions to the entries.
        // Only blocks whose TSV changed are looked at. With save = false nothing is written to CEDAR.
        async function applyStep(entries, prevVersion, nextVersion, save) {
            const prevTag = toTag(prevVersion);
            const nextTag = toTag(nextVersion);
            const prev = await loadOfficialBlocks(prevTag);
            const next = await loadOfficialBlocks(nextTag);
            const report = {version: toPavVersion(nextVersion), blocks: [], missingTemplates: []};

            for (const block of Object.keys(next).sort()) {
                if (prev[block] === next[block]) {
                    continue;
                }
                const template = entries.find(function (entry) {
                    return isTemplate(entry) && entry.json && entry.json['schema:identifier'] === block;
                });
                if (!template) {
                    report.missingTemplates.push(block);
                    continue;
                }
                if (!prev[block]) {
                    // A block that is new in Dataverse but already has an ARP template: there is nothing to compare with
                    continue;
                }
                const diff = merge.diffOfficial(await convert(prevTag, block, prev[block]),
                    await convert(nextTag, block, next[block]));
                if (!merge.isEmptyDiff(diff)) {
                    report.blocks.push(await applyBlock(entries, template, block, diff, save));
                }
            }
            // Also when the block did not change: the drafts may still have values ARP does not offer
            await restrictInto(report, entries, nextTag);
            // and may still lack the Hungarian texts of the language pack
            await translateInto(report, entries);
            return report;
        }

        // Restricts the drafts and adds the changes to the block reports of the version report
        async function restrictInto(report, entries, tag) {
            (await restrictDrafts(entries, tag)).forEach(function (restricted) {
                let blockReport = report.blocks.find(function (item) {
                    return item.templateId === restricted.entry.json['@id'];
                });
                if (!blockReport) {
                    blockReport = blockReportOf(restricted.block, restricted.entry);
                    report.blocks.push(blockReport);
                }
                blockReport.applied.push(restricted.change);
            });
        }

        // Removes the vocabulary values ARP does not offer from the templates and adds the ones they lack
        // (see RESTRICTED_VOCABULARIES). The values ARP offers are the ones of the official block at the tag.
        // Returns one {entry, block, change} for every field that lost or gained values.
        async function restrictDrafts(entries, tag) {
            const official = await loadOfficialBlocks(tag);
            const changes = [];
            entries.filter(function (entry) {
                return isTemplate(entry) && entry.json && RESTRICTED_VOCABULARIES[entry.json['schema:identifier']];
            }).forEach(function (entry) {
                const block = entry.json['schema:identifier'];
                if (!official[block]) {
                    return;
                }
                const values = restrictedValues(block, official[block]);
                Object.keys(values).forEach(function (field) {
                    const result = merge.restrictLiterals(entry.json, field, values[field]);
                    const added = merge.addMissingLiterals(entry.json, field, values[field]).added;
                    if (result.removed.length > 0 || added.length > 0) {
                        entry.changed = true;
                        changes.push({entry: entry, block: block, change: {
                            kind: 'restrictedLiterals', name: field, removed: result.removed.length,
                            added: added.length, kept: result.kept + added.length
                        }});
                    }
                });
            });
            return changes;
        }

        // Adds the missing Hungarian texts (hunName, hunLabel, hunDescription) from the Dataverse language pack
        // to the templates and to the standalone elements in their folders, so the published versions carry them.
        // Texts the resources already have are kept. Returns one {entry, template, block, change} for every
        // resource that got texts.
        async function translateDrafts(entries) {
            const jobs = [];
            const seen = new Set();
            entries.filter(function (entry) {
                return isTemplate(entry) && entry.json && entry.json['schema:identifier'];
            }).forEach(function (template) {
                entries.filter(function (entry) {
                    return entry === template || (!isTemplate(entry) && entry.folderIds.includes(template.folderId));
                }).forEach(function (entry) {
                    // An element in the folder of more than one template is translated once
                    if (!seen.has(entry)) {
                        seen.add(entry);
                        jobs.push({entry: entry, template: template, block: template.json['schema:identifier']});
                    }
                });
            });
            const changes = [];
            await forEachBatch(jobs, async function (job) {
                await loadJson(job.entry);
                const result = await addHunTranslations(job.entry.json, job.block);
                if (result && result.added > 0) {
                    job.entry.json = result.resource;
                    job.entry.changed = true;
                    changes.push({entry: job.entry, template: job.template, block: job.block, change: {
                        kind: 'hunTranslations', name: result.resource['schema:name'], added: result.added
                    }});
                }
            });
            return changes;
        }

        // Translates the drafts and adds the changes to the block reports of the version report.
        // An element that got texts is listed among the updated resources of its template too.
        async function translateInto(report, entries) {
            (await translateDrafts(entries)).forEach(function (translated) {
                let blockReport = report.blocks.find(function (item) {
                    return item.templateId === translated.template.json['@id'];
                });
                if (!blockReport) {
                    blockReport = blockReportOf(translated.block, translated.template);
                    report.blocks.push(blockReport);
                }
                blockReport.applied.push(translated.change);
                if (translated.entry !== translated.template
                    && !blockReport.updatedResources.includes(translated.change.name)) {
                    blockReport.updatedResources.push(translated.change.name);
                }
            });
        }

        function blockReportOf(block, template) {
            return {
                block: block,
                template: template.json['schema:name'],
                templateId: template.json['@id'],
                applied: [],
                keptArp: [],
                reportOnly: [],
                updatedResources: []
            };
        }

        // Applies the changes of one block to its template and to the standalone elements in the folder
        // of the template (ARP keeps those in "elements"). Fields are embedded, they have no resource of their own.
        async function applyBlock(entries, template, block, diff, save) {
            const scope = entries.filter(function (entry) {
                return entry === template || (!isTemplate(entry) && entry.folderIds.includes(template.folderId));
            });
            await forEachBatch(scope, loadJson);

            const blockUri = merge.blockUriOf(template.json);
            const fullDiff = await withStandaloneNodes(diff, template, scope, blockUri, save);
            const report = Object.assign(blockReportOf(block, template), {reportOnly: diff.reportOnly});
            scope.forEach(function (entry) {
                const result = merge.applyDiff(entry.json, fullDiff, blockUri);
                entry.changed = entry.changed || result.applied.length > 0;
                if (entry === template) {
                    report.applied = result.applied;
                    report.keptArp = result.keptArp;
                } else if (result.applied.length > 0) {
                    report.updatedResources.push(entry.json['schema:name']);
                }
            });
            return report;
        }

        // Returns the diff with every new element replaced by its standalone resource.
        // Only the elements the template does not have yet get a standalone resource.
        async function withStandaloneNodes(diff, template, scope, blockUri, save) {
            const missing = merge.applyDiff(copy(template.json), diff, blockUri).applied.filter(function (change) {
                return change.kind === 'addedField';
            }).map(function (change) {
                return change.name;
            });
            const addedFields = [];
            for (const added of diff.addedFields) {
                if (!missing.includes(added.name)) {
                    addedFields.push(added);
                    continue;
                }
                const value = copy(added.value);
                const node = merge.resolveTermUris(merge.unwrap(value), blockUri);
                const standalone = await standaloneOf(node, template, scope, save);
                addedFields.push(Object.assign({}, added, {value: merge.withNode(value, standalone)}));
            }
            return Object.assign({}, diff, {addedFields: addedFields});
        }

        // The standalone resource of a new element: the one that is already in the folder, or a new one.
        // A new field stays embedded as the converter made it, like the fields ARP already has.
        // Elements inside a new element are made first, so the element embeds the saved ones.
        async function standaloneOf(node, template, scope, save) {
            if (!merge.isContainer(node)) {
                return node;
            }
            for (const name of merge.childNames(node)) {
                const value = node.properties[name];
                const child = await standaloneOf(merge.unwrap(value), template, scope, save);
                node.properties[name] = merge.withNode(value, child);
            }
            const existing = scope.find(function (entry) {
                return entry.json['@type'] === node['@type'] && entry.json['schema:name'] === node['schema:name'];
            });
            if (existing) {
                return copy(existing.json);
            }
            // The converter gives a temporary id and leaves out what CEDAR wants on a standalone resource
            delete node['@id'];
            node['pav:version'] = node['pav:version'] || '0.0.1';
            node['bibo:status'] = node['bibo:status'] || 'bibo:draft';
            if (!save) {
                return node;
            }
            const folderId = await arpService.findOrCreateChildFolder(template.folderId, 'elements',
                'elements description');
            return arpService.createResource(folderId, node, 'ARP.dataverseUpgrade.error.create');
        }

        // ---------- the steps around the merge ----------

        // Tells how a run would start:
        //   'published': every resource is published, the run archives first
        //   'draft': every resource is a draft, the run continues a stopped run
        //   'mixed' or 'empty': the run is not possible
        async function inspectStart(folderId) {
            const entries = await listTree(folderId);
            const published = entries.filter(isPublished);
            let state = 'mixed';
            if (entries.length === 0) {
                state = 'empty';
            } else if (published.length === entries.length) {
                state = 'published';
            } else if (published.length === 0) {
                state = 'draft';
            }
            return {state: state, currentVersion: highestVersion(published)};
        }

        // How a run from this current version starts. As inspectStart, but a folder of drafts is either
        //   'unpublished': the current version is not in Versions yet. The run publishes the drafts as the
        //                  current version first, then archives it like every other version.
        //   'draft': an earlier run archived the current version already and stopped. The run continues it.
        async function startOf(folderId, currentVersion) {
            const start = await inspectStart(folderId);
            if (start.state === 'draft') {
                const archived = await arpService.findVersionFolder(folderId, CedarUser.getHomeFolderId(),
                    toPavVersion(parseVersion(currentVersion)));
                start.state = archived ? 'draft' : 'unpublished';
            }
            return start;
        }

        function highestVersion(entries) {
            const versions = entries.map(function (entry) {
                return entry.resource['pav:version'];
            }).filter(function (version) {
                return /^\d+\.\d+\.\d+$/.test(version);
            });
            versions.sort(function (first, second) {
                return versionNumber(parseVersion(first)) - versionNumber(parseVersion(second));
            });
            return versions.pop() || null;
        }

        async function archiveAndDraft(folderId) {
            const inspection = await arpService.inspectFolderForBump(folderId);
            if (inspection.blocked) {
                throw upgradeError(inspection.blocked === 'empty' ? 'empty' : 'mixed');
            }
            await arpService.bumpVersions(folderId, CedarUser.getHomeFolderId(), inspection);
        }

        function validate(entry) {
            return new Promise(function (resolve, reject) {
                AuthorizedBackendService.doCall(arpService.validateResource(entry.json), resolve, function (error) {
                    UIMessageService.showArpError('ARP.validate.errorTitle', 'ARP.validate.error', error);
                    reject(upgradeError('validation', {name: entry.json['schema:name']}));
                });
            });
        }

        async function publish(folderId, version) {
            const inspection = await arpService.inspectFolderForPublishAll(folderId);
            if (inspection.blocked) {
                throw upgradeError(inspection.blocked === 'empty' ? 'empty' : 'mixed');
            }
            await arpService.publishAll(inspection.resources, version);
        }

        // ---------- preview and run ----------

        // Shows what a run would change. The folder is read once, all changes are made in memory only.
        // Returns one report per target version:
        //   {version, blocks: [{block, template, applied, keptArp, reportOnly, updatedResources}], missingTemplates}
        async function preview(folderId, currentVersion, targetVersions) {
            const versions = parseVersions(currentVersion, targetVersions);
            const start = await startOf(folderId, currentVersion);
            const entries = await listTree(folderId);
            const templates = entries.filter(isTemplate);
            await forEachBatch(templates, loadJson);
            await forEachBatch(templates, function (template) {
                return restoreIdentifier(template, false);
            });
            const reports = [];
            if (start.state === 'unpublished') {
                const report = {version: toPavVersion(versions[0]), blocks: [], missingTemplates: []};
                await restrictInto(report, entries, toTag(versions[0]));
                await translateInto(report, entries);
                reports.push(report);
            }
            for (let index = 1; index < versions.length; index++) {
                reports.push(await applyStep(entries, versions[index - 1], versions[index], false));
            }
            return reports;
        }

        // Upgrades the folder to each target version in turn and stops on the first error.
        // A folder of drafts that was never published is first published as the current version.
        // onProgress(step, version, report) is called with the steps 'restrict', 'archive', 'apply', 'validate',
        // 'publish' and 'done'. Only 'done' has a report. Returns the reports of all versions, the current
        // version first when it was published by this run.
        async function run(folder, currentVersion, targetVersions, onProgress) {
            const versions = parseVersions(currentVersion, targetVersions);
            const folderId = folder['@id'];
            const progress = onProgress || function () {};
            const start = await startOf(folderId, currentVersion);
            if (start.state === 'mixed' || start.state === 'empty') {
                throw upgradeError(start.state);
            }
            const reports = [];
            if (start.state === 'unpublished') {
                reports.push(await startStep(folderId, versions[0], progress));
            }
            for (let index = 1; index < versions.length; index++) {
                // In a stopped run the current version was archived already
                const archiveFirst = index > 1 || start.state !== 'draft';
                reports.push(await runStep(folderId, versions[index - 1], versions[index], archiveFirst, progress));
            }
            return reports;
        }

        // Makes the current version from drafts that were never published: keeps only the values ARP offers,
        // e.g. the ISO 639-2 languages, adds the Hungarian texts of the language pack and publishes everything
        // as that version
        async function startStep(folderId, currentVersion, onProgress) {
            const version = toPavVersion(currentVersion);
            onProgress('restrict', version);
            const entries = await listTree(folderId);
            const templates = entries.filter(isTemplate);
            await forEachBatch(templates, loadJson);
            await forEachBatch(templates, function (template) {
                return restoreIdentifier(template, false);
            });
            const report = {version: version, blocks: [], missingTemplates: []};
            await restrictInto(report, templates, toTag(currentVersion));
            await translateInto(report, entries);
            const changed = entries.filter(function (entry) {
                return entry.changed;
            });
            await forEachBatch(changed, saveEntry);

            onProgress('validate', version);
            await forEachBatch(changed.filter(isTemplate), validate);

            onProgress('publish', version);
            await publish(folderId, version);

            onProgress('done', version, report);
            return report;
        }

        async function runStep(folderId, prevVersion, nextVersion, archiveFirst, onProgress) {
            const version = toPavVersion(nextVersion);
            if (archiveFirst) {
                onProgress('archive', version);
                await archiveAndDraft(folderId);
            }

            onProgress('apply', version);
            const entries = await listTree(folderId);
            await forEachBatch(entries, loadJson);
            await forEachBatch(entries, function (entry) {
                return restoreIdentifier(entry, true);
            });
            const report = await applyStep(entries, prevVersion, nextVersion, true);
            await forEachBatch(entries.filter(function (entry) {
                return entry.changed;
            }), saveEntry);

            // Every template of a changed block is checked, also when a stopped run already saved the changes
            onProgress('validate', version);
            await forEachBatch(entries.filter(function (entry) {
                return report.blocks.some(function (block) {
                    return block.templateId === entry.json['@id'];
                });
            }), validate);

            onProgress('publish', version);
            await publish(folderId, version);

            onProgress('done', version, report);
            return report;
        }
    }
});
