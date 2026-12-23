// GEOSCOPE: real seismograms, station by station. Sound in geoscope-sound.js, stations and map in geoscope-data.js.
{
const about = (h, ...p) => `<h2>${h}</h2>` + p.map(x => `<p>${x}</p>`).join('');
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`, GEO = 'https://geoscope.ipgp.fr/index.php/', DOI = link('https://doi.org/10.18715/GEOSCOPE.G', 'doi:10.18715/GEOSCOPE.G');
const texts = {
en: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Quiet day', noise: 'Noise', note: 'Note', pedal: 'Pedal', tone: 'From raw noise to a note', mood: 'Mood', near: 'Station closer to Idaho', far: 'Station farther from Idaho', station: 'GEOSCOPE station', map: 'World map centred on Idaho, with the GEOSCOPE stations', trace: 'Seismogram of the chosen station', logo: 'GEOSCOPE, website of the observatory',
  load: 'Loading the sounds: {p}%', fail: 'The sounds did not arrive. Press a key to try again.', fi: '{km} km away, first waves after {m} min {s} s', fc: 'Background noise on 1 February 2020 at {id}',
  about: about('The Earth plucks the string', '<b>The sounds</b> are real seismograms: the vertical component (BHZ) of 24 stations of the GEOSCOPE network, played 2048 times faster on middle C. One hour of ground motion then lasts less than two seconds.', '<b>Idaho earthquake.</b> Magnitude 6.5, 31 March 2020 at 23:52 UTC, near Stanley. Each note starts when the first waves reach the station; the surface waves follow. The farther the station, the longer they take.', '<b>Quiet day.</b> 1 February 2020, 0:00 to 1:00 UTC, with no large earthquake: you mostly hear the Earth’s background noise. The note lasts as long as you hold the key and never starts at the same moment.', '<b>Pitch.</b> A sped-up seismogram has no clear pitch, so here it excites a virtual string tuned to the key. The slider goes from the raw noise, only transposed, to a well-tuned note.', '<b>What is adjusted:</b> the sounds are filtered (0.01 to 4.5 Hz) and their volume is partly evened out, so that the very faint first waves can be heard. The seismogram drawn is not evened out; the earthquake is smoothed over 8 seconds to bring out the slow waves.', '<b>The map</b> is centred on Idaho: distance from the centre is the true distance to the earthquake. White circle: first waves, from computed times (iasp91 model). Red circle: surface waves, at about 3.8 km/s.', `Data: ${link(GEO + 'en', 'GEOSCOPE observatory, IPGP and EOST')} (network G, ${DOI}), via EarthScope. Earthquake: USGS. Map: Natural Earth.`) },
fr: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Jour calme', noise: 'Bruit', note: 'Note', pedal: 'Pédale', tone: 'Du bruit brut à la note', mood: 'Ambiance', near: 'Station plus proche de l’Idaho', far: 'Station plus loin de l’Idaho', station: 'Station GEOSCOPE', map: 'Carte du monde centrée sur l’Idaho, avec les stations GEOSCOPE', trace: 'Sismogramme de la station choisie', logo: 'GEOSCOPE, site de l’observatoire',
  load: 'Chargement des sons : {p} %', fail: 'Les sons ne sont pas arrivés. Touchez une touche pour réessayer.', fi: 'À {km} km, premières ondes après {m} min {s} s', fc: 'Le bruit de fond du 1er février 2020, à {id}',
  about: about('La Terre pince la corde', '<b>Les sons</b> sont de vrais sismogrammes : la composante verticale (BHZ) de 24 stations du réseau GEOSCOPE, accélérée 2048 fois sur le Do central. Une heure de mouvement du sol dure alors moins de deux secondes.', '<b>Séisme de l’Idaho.</b> Magnitude 6,5, le 31 mars 2020 à 23 h 52 UTC, près de Stanley. Chaque note commence à l’arrivée des premières ondes à la station, puis viennent les ondes de surface. Plus la station est loin, plus elles se font attendre.', '<b>Jour calme.</b> Le 1<sup>er</sup> février 2020, de 0 h à 1 h UTC, sans grand séisme : on entend surtout le bruit de fond de la Terre. La note tient tant que la touche est enfoncée et ne part jamais du même instant.', '<b>La hauteur.</b> Un sismogramme accéléré n’a pas de note précise. Il excite donc ici une corde virtuelle accordée sur la touche. Le curseur va du bruit brut, seulement transposé, à la note bien accordée.', '<b>Ce qui est ajusté :</b> les sons sont filtrés (0,01 à 4,5 Hz) et leur volume est en partie égalisé, pour que les premières ondes, très faibles, s’entendent. Le sismogramme dessiné n’est pas égalisé ; celui du séisme est lissé sur 8 secondes pour faire ressortir les ondes lentes.', '<b>La carte</b> est centrée sur l’Idaho : la distance au centre est la vraie distance au séisme. Cercle blanc : premières ondes, d’après les temps calculés (modèle iasp91). Cercle rouge : ondes de surface, à 3,8 km/s environ.', `Données : ${link(GEO + 'fr', 'observatoire GEOSCOPE, IPGP et EOST')} (réseau G, ${DOI}), via EarthScope. Séisme : USGS. Fond de carte : Natural Earth.`) },
ja: { name: 'GEOSCOPE', idaho: 'アイダホ 2020', calme: '静かな日', noise: 'ノイズ', note: '音程', pedal: 'ペダル', tone: '生のノイズから音程のある音へ', mood: '雰囲気', near: 'アイダホにより近い観測点', far: 'アイダホからより遠い観測点', station: 'GEOSCOPE 観測点', map: 'アイダホを中心とした世界地図と GEOSCOPE 観測点', trace: '選んだ観測点の地震波形', logo: 'GEOSCOPE 観測網のサイト',
  load: '音を読み込み中：{p}%', fail: '音を読み込めませんでした。鍵盤を押すと再試行します。', fi: '距離 {km} km、最初の波は {m} 分 {s} 秒後', fc: '2020年2月1日の背景ノイズ（{id}）',
  about: about('地球が弦をはじく', '<b>音</b>は本物の地震波形です。GEOSCOPE 観測網の 24 観測点の上下動成分（BHZ）を、中央のドで 2048 倍に速めています。1 時間の地面の動きが 2 秒足らずになります。', '<b>アイダホの地震。</b>マグニチュード 6.5、2020年3月31日 23時52分（UTC）、スタンレー付近。どの音も最初の波が観測点に届いた時に始まり、その後に表面波が来ます。遠い観測点ほど表面波は遅れて届きます。', '<b>静かな日。</b>2020年2月1日 0時〜1時（UTC）。大きな地震はなく、主に地球の背景ノイズが聞こえます。鍵盤を押している間は音が続き、始まる時刻は毎回変わります。', '<b>音の高さ。</b>速めた地震波形にははっきりした音程がありません。そこで、鍵盤に合わせて調律した仮想の弦を地震波で鳴らしています。スライダーで、移調しただけの生のノイズから、音程のはっきりした音まで変えられます。', '<b>調整した点：</b>音には 0.01〜4.5 Hz のフィルターをかけ、とても弱い最初の波も聞こえるように音量を一部そろえています。表示の波形は音量をそろえていません。地震の波形は、ゆっくりした波が見えるように 8 秒で平滑化しています。', '<b>地図</b>の中心はアイダホで、中心からの距離が震央までの実際の距離です。白い円：最初の波（iasp91 モデルによる計算走時）。赤い円：表面波（約 3.8 km/s）。', `データ：${link(GEO + 'en', 'GEOSCOPE 観測網（IPGP、EOST）')}（ネットワーク G、${DOI}）、EarthScope 経由。地震：USGS。地図：Natural Earth。`) },
de: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Ruhiger Tag', noise: 'Rauschen', note: 'Ton', pedal: 'Pedal', tone: 'Vom rohen Rauschen zum Ton', mood: 'Stimmung', near: 'Station näher an Idaho', far: 'Station weiter von Idaho', station: 'GEOSCOPE-Station', map: 'Weltkarte mit Idaho in der Mitte und den GEOSCOPE-Stationen', trace: 'Seismogramm der gewählten Station', logo: 'GEOSCOPE, Website des Observatoriums',
  load: 'Klänge werden geladen: {p} %', fail: 'Die Klänge sind nicht angekommen. Taste drücken, um es erneut zu versuchen.', fi: '{km} km entfernt, erste Wellen nach {m} min {s} s', fc: 'Hintergrundrauschen am 1. Februar 2020, {id}',
  about: about('Die Erde zupft die Saite', '<b>Die Klänge</b> sind echte Seismogramme: die Vertikalkomponente (BHZ) von 24 Stationen des GEOSCOPE-Netzes, auf dem mittleren C 2048-mal schneller abgespielt. Eine Stunde Bodenbewegung dauert dann weniger als zwei Sekunden.', '<b>Erdbeben in Idaho.</b> Magnitude 6,5, 31. März 2020 um 23:52 UTC, bei Stanley. Jeder Ton beginnt, wenn die ersten Wellen die Station erreichen; danach kommen die Oberflächenwellen. Je weiter die Station, desto länger brauchen sie.', '<b>Ruhiger Tag.</b> 1. Februar 2020, 0 bis 1 Uhr UTC, ohne großes Erdbeben: Man hört vor allem das Hintergrundrauschen der Erde. Der Ton hält, solange die Taste gedrückt ist, und beginnt nie im selben Moment.', '<b>Die Tonhöhe.</b> Ein beschleunigtes Seismogramm hat keine klare Tonhöhe. Es regt hier deshalb eine virtuelle Saite an, die auf die Taste gestimmt ist. Der Regler reicht vom rohen, nur transponierten Rauschen bis zum sauber gestimmten Ton.', '<b>Was angepasst ist:</b> Die Klänge sind gefiltert (0,01 bis 4,5 Hz) und ihre Lautstärke ist teilweise ausgeglichen, damit die sehr schwachen ersten Wellen hörbar sind. Das gezeichnete Seismogramm ist nicht ausgeglichen; das des Erdbebens ist über 8 Sekunden geglättet, damit die langsamen Wellen hervortreten.', '<b>Die Karte</b> ist auf Idaho zentriert: Der Abstand zur Mitte ist die wahre Entfernung zum Erdbeben. Weißer Kreis: erste Wellen nach berechneten Laufzeiten (Modell iasp91). Roter Kreis: Oberflächenwellen mit etwa 3,8 km/s.', `Daten: ${link(GEO + 'en', 'GEOSCOPE-Observatorium, IPGP und EOST')} (Netz G, ${DOI}), über EarthScope. Erdbeben: USGS. Karte: Natural Earth.`) },
no: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Rolig dag', noise: 'Støy', note: 'Tone', pedal: 'Pedal', tone: 'Fra rå støy til tone', mood: 'Stemning', near: 'Stasjon nærmere Idaho', far: 'Stasjon lenger fra Idaho', station: 'GEOSCOPE-stasjon', map: 'Verdenskart sentrert på Idaho, med GEOSCOPE-stasjonene', trace: 'Seismogram for den valgte stasjonen', logo: 'GEOSCOPE, observatoriets nettsted',
  load: 'Laster lydene: {p} %', fail: 'Lydene kom ikke fram. Trykk på en tangent for å prøve igjen.', fi: '{km} km unna, første bølger etter {m} min {s} s', fc: 'Bakgrunnsstøy 1. februar 2020 ved {id}',
  about: about('Jorda klimprer på strengen', '<b>Lydene</b> er ekte seismogrammer: den vertikale komponenten (BHZ) fra 24 stasjoner i GEOSCOPE-nettet, spilt 2048 ganger raskere på enstrøken C. En time med bakkebevegelse varer da under to sekunder.', '<b>Jordskjelvet i Idaho.</b> Magnitude 6,5, 31. mars 2020 kl. 23.52 UTC, nær Stanley. Hver tone starter når de første bølgene når stasjonen; så kommer overflatebølgene. Jo lenger unna stasjonen er, desto lenger tid tar de.', '<b>Rolig dag.</b> 1. februar 2020, kl. 0 til 1 UTC, uten store jordskjelv: Du hører mest jordas bakgrunnsstøy. Tonen varer så lenge du holder tangenten nede, og starter aldri på samme sted.', '<b>Tonehøyden.</b> Et seismogram i høy fart har ingen klar tonehøyde. Her setter det derfor en virtuell streng, stemt etter tangenten, i sving. Glidebryteren går fra rå støy, bare transponert, til en ren tone.', '<b>Dette er justert:</b> Lydene er filtrert (0,01 til 4,5 Hz), og volumet er delvis jevnet ut, slik at de svært svake første bølgene høres. Seismogrammet som tegnes, er ikke jevnet ut; jordskjelvet er glattet over 8 sekunder for å få fram de langsomme bølgene.', '<b>Kartet</b> er sentrert på Idaho: Avstanden fra midten er den virkelige avstanden til jordskjelvet. Hvit sirkel: første bølger, fra beregnede gangtider (modellen iasp91). Rød sirkel: overflatebølger, med omtrent 3,8 km/s.', `Data: ${link(GEO + 'en', 'GEOSCOPE-observatoriet, IPGP og EOST')} (nettverk G, ${DOI}), via EarthScope. Jordskjelv: USGS. Kart: Natural Earth.`) },
zh: { name: 'GEOSCOPE', idaho: '愛達荷 2020', calme: '平靜的一天', noise: '噪聲', note: '音高', pedal: '踏板', tone: '從原始噪聲到音符', mood: '氛圍', near: '離愛達荷較近的測站', far: '離愛達荷較遠的測站', station: 'GEOSCOPE 測站', map: '以愛達荷為中心的世界地圖與 GEOSCOPE 測站', trace: '所選測站的地震圖', logo: 'GEOSCOPE 觀測網網站',
  load: '正在載入聲音：{p}%', fail: '聲音未能載入。按任一琴鍵重試。', fi: '距離 {km} 公里，首波於 {m} 分 {s} 秒後到達', fc: '2020年2月1日 {id} 的背景噪聲',
  about: about('地球撥動琴弦', '<b>聲音</b>是真實的地震圖：GEOSCOPE 觀測網 24 個測站的垂直分量（BHZ），在中央 C 上加速 2048 倍。一小時的地面運動因此不到兩秒。', '<b>愛達荷地震。</b>規模 6.5，2020年3月31日 23:52（UTC），史丹利附近。每個音都從首波到達測站時開始，隨後是表面波。測站越遠，表面波來得越晚。', '<b>平靜的一天。</b>2020年2月1日 0 時至 1 時（UTC），沒有大地震，主要聽到地球的背景噪聲。按住琴鍵時聲音會持續，每次開始的時刻都不同。', '<b>音高。</b>加速後的地震圖沒有明確的音高，所以在這裡用它激發一根按琴鍵調好音的虛擬琴弦。滑桿可從只經移調的原始噪聲，一直調到音準清晰的音符。', '<b>經過調整的部分：</b>聲音經過濾波（0.01 至 4.5 Hz），音量也部分拉平，讓極弱的首波也能聽見。畫出的地震圖沒有拉平；地震的那一幅以 8 秒平滑，以凸顯緩慢的波。', '<b>地圖</b>以愛達荷為中心，與中心的距離就是到震央的真實距離。白圈：首波，依計算走時（iasp91 模型）。紅圈：表面波，約 3.8 km/s。', `資料：${link(GEO + 'en', 'GEOSCOPE 觀測網，IPGP 與 EOST')}（網絡 G，${DOI}），經 EarthScope 取得。地震：USGS。地圖：Natural Earth。`) },
pt: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Dia calmo', noise: 'Ruído', note: 'Nota', pedal: 'Pedal', tone: 'Do ruído bruto à nota', mood: 'Ambiente', near: 'Estação mais perto do Idaho', far: 'Estação mais longe do Idaho', station: 'Estação GEOSCOPE', map: 'Mapa do mundo centrado no Idaho, com as estações GEOSCOPE', trace: 'Sismograma da estação escolhida', logo: 'GEOSCOPE, site do observatório',
  load: 'A carregar os sons: {p}%', fail: 'Os sons não chegaram. Toque numa tecla para tentar de novo.', fi: 'A {km} km, primeiras ondas após {m} min {s} s', fc: 'Ruído de fundo de 1 de fevereiro de 2020, em {id}',
  about: about('A Terra dedilha a corda', '<b>Os sons</b> são sismogramas verdadeiros: a componente vertical (BHZ) de 24 estações da rede GEOSCOPE, acelerada 2048 vezes no Dó central. Uma hora de movimento do solo dura então menos de dois segundos.', '<b>Sismo do Idaho.</b> Magnitude 6,5, 31 de março de 2020 às 23h52 UTC, perto de Stanley. Cada nota começa quando as primeiras ondas chegam à estação; depois vêm as ondas de superfície. Quanto mais longe a estação, mais elas demoram.', '<b>Dia calmo.</b> 1 de fevereiro de 2020, das 0h à 1h UTC, sem grandes sismos: ouve-se sobretudo o ruído de fundo da Terra. A nota dura enquanto a tecla estiver premida e nunca começa no mesmo instante.', '<b>A altura do som.</b> Um sismograma acelerado não tem uma nota definida. Por isso, aqui ele excita uma corda virtual afinada pela tecla. O cursor vai do ruído bruto, apenas transposto, à nota bem afinada.', '<b>O que foi ajustado:</b> os sons são filtrados (0,01 a 4,5 Hz) e o volume é parcialmente nivelado, para que se ouçam as primeiras ondas, muito fracas. O sismograma desenhado não é nivelado; o do sismo é suavizado em 8 segundos para realçar as ondas lentas.', '<b>O mapa</b> está centrado no Idaho: a distância ao centro é a distância real ao sismo. Círculo branco: primeiras ondas, segundo tempos calculados (modelo iasp91). Círculo vermelho: ondas de superfície, a cerca de 3,8 km/s.', `Dados: ${link(GEO + 'en', 'observatório GEOSCOPE, IPGP e EOST')} (rede G, ${DOI}), via EarthScope. Sismo: USGS. Mapa: Natural Earth.`) },
ru: { name: 'GEOSCOPE', idaho: 'Айдахо 2020', calme: 'Тихий день', noise: 'Шум', note: 'Нота', pedal: 'Педаль', tone: 'От сырого шума к ноте', mood: 'Атмосфера', near: 'Станция ближе к Айдахо', far: 'Станция дальше от Айдахо', station: 'Станция GEOSCOPE', map: 'Карта мира с центром в Айдахо и станции GEOSCOPE', trace: 'Сейсмограмма выбранной станции', logo: 'GEOSCOPE, сайт обсерватории',
  load: 'Загрузка звуков: {p} %', fail: 'Звуки не загрузились. Нажмите клавишу, чтобы повторить.', fi: '{km} км, первые волны через {m} мин {s} с', fc: 'Фоновый шум 1 февраля 2020 года, {id}',
  about: about('Земля трогает струну', '<b>Звуки</b> — настоящие сейсмограммы: вертикальная компонента (BHZ) 24 станций сети GEOSCOPE, ускоренная в 2048 раз на до первой октавы. Час движения грунта длится тогда меньше двух секунд.', '<b>Землетрясение в Айдахо.</b> Магнитуда 6,5, 31 марта 2020 года в 23:52 UTC, близ Стэнли. Каждая нота начинается с прихода первых волн на станцию, затем приходят поверхностные волны. Чем дальше станция, тем дольше их ждать.', '<b>Тихий день.</b> 1 февраля 2020 года, с 0 до 1 часа UTC, без крупных землетрясений: слышен в основном фоновый шум Земли. Нота звучит, пока нажата клавиша, и каждый раз начинается с другого момента.', '<b>Высота звука.</b> У ускоренной сейсмограммы нет ясной высоты, поэтому здесь она возбуждает виртуальную струну, настроенную на клавишу. Ползунок ведёт от сырого, только транспонированного шума к чисто настроенной ноте.', '<b>Что изменено:</b> звуки отфильтрованы (0,01–4,5 Гц), а громкость частично выровнена, чтобы были слышны очень слабые первые волны. Нарисованная сейсмограмма не выровнена; запись землетрясения сглажена по 8 секундам, чтобы выделить медленные волны.', '<b>Карта</b> построена вокруг Айдахо: расстояние от центра — истинное расстояние до землетрясения. Белый круг: первые волны по расчётным временам (модель iasp91). Красный круг: поверхностные волны, около 3,8 км/с.', `Данные: ${link(GEO + 'en', 'обсерватория GEOSCOPE, IPGP и EOST')} (сеть G, ${DOI}), через EarthScope. Землетрясение: USGS. Карта: Natural Earth.`) },
it: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Giorno calmo', noise: 'Rumore', note: 'Nota', pedal: 'Pedale', tone: 'Dal rumore grezzo alla nota', mood: 'Atmosfera', near: 'Stazione più vicina all’Idaho', far: 'Stazione più lontana dall’Idaho', station: 'Stazione GEOSCOPE', map: 'Mappa del mondo centrata sull’Idaho, con le stazioni GEOSCOPE', trace: 'Sismogramma della stazione scelta', logo: 'GEOSCOPE, sito dell’osservatorio',
  load: 'Caricamento dei suoni: {p}%', fail: 'I suoni non sono arrivati. Premi un tasto per riprovare.', fi: 'A {km} km, prime onde dopo {m} min {s} s', fc: 'Rumore di fondo del 1° febbraio 2020, a {id}',
  about: about('La Terra pizzica la corda', '<b>I suoni</b> sono veri sismogrammi: la componente verticale (BHZ) di 24 stazioni della rete GEOSCOPE, accelerata 2048 volte sul Do centrale. Un’ora di movimento del suolo dura così meno di due secondi.', '<b>Terremoto dell’Idaho.</b> Magnitudo 6,5, 31 marzo 2020 alle 23:52 UTC, vicino a Stanley. Ogni nota comincia quando le prime onde arrivano alla stazione; poi arrivano le onde di superficie. Più la stazione è lontana, più si fanno attendere.', '<b>Giorno calmo.</b> 1° febbraio 2020, dalle 0 all’1 UTC, senza grandi terremoti: si sente soprattutto il rumore di fondo della Terra. La nota dura finché il tasto è premuto e non parte mai dallo stesso istante.', '<b>L’altezza.</b> Un sismogramma accelerato non ha una nota precisa. Qui eccita quindi una corda virtuale accordata sul tasto. Il cursore va dal rumore grezzo, solo trasposto, alla nota ben accordata.', '<b>Che cosa è regolato:</b> i suoni sono filtrati (da 0,01 a 4,5 Hz) e il volume è in parte livellato, perché si sentano le prime onde, molto deboli. Il sismogramma disegnato non è livellato; quello del terremoto è smussato su 8 secondi per far risaltare le onde lente.', '<b>La mappa</b> è centrata sull’Idaho: la distanza dal centro è la vera distanza dal terremoto. Cerchio bianco: prime onde, dai tempi calcolati (modello iasp91). Cerchio rosso: onde di superficie, a circa 3,8 km/s.', `Dati: ${link(GEO + 'en', 'osservatorio GEOSCOPE, IPGP ed EOST')} (rete G, ${DOI}), tramite EarthScope. Terremoto: USGS. Mappa: Natural Earth.`) },
es: { name: 'GEOSCOPE', idaho: 'Idaho 2020', calme: 'Día tranquilo', noise: 'Ruido', note: 'Nota', pedal: 'Pedal', tone: 'Del ruido bruto a la nota', mood: 'Ambiente', near: 'Estación más cercana a Idaho', far: 'Estación más lejana de Idaho', station: 'Estación GEOSCOPE', map: 'Mapa del mundo centrado en Idaho, con las estaciones GEOSCOPE', trace: 'Sismograma de la estación elegida', logo: 'GEOSCOPE, sitio del observatorio',
  load: 'Cargando los sonidos: {p} %', fail: 'Los sonidos no han llegado. Pulsa una tecla para reintentar.', fi: 'A {km} km, primeras ondas tras {m} min {s} s', fc: 'Ruido de fondo del 1 de febrero de 2020, en {id}',
  about: about('La Tierra puntea la cuerda', '<b>Los sonidos</b> son sismogramas reales: la componente vertical (BHZ) de 24 estaciones de la red GEOSCOPE, acelerada 2048 veces en el Do central. Una hora de movimiento del suelo dura así menos de dos segundos.', '<b>Terremoto de Idaho.</b> Magnitud 6,5, 31 de marzo de 2020 a las 23:52 UTC, cerca de Stanley. Cada nota empieza cuando las primeras ondas llegan a la estación; después vienen las ondas superficiales. Cuanto más lejos está la estación, más tardan.', '<b>Día tranquilo.</b> 1 de febrero de 2020, de 0 a 1 h UTC, sin grandes terremotos: se oye sobre todo el ruido de fondo de la Tierra. La nota dura mientras se mantiene la tecla y nunca empieza en el mismo instante.', '<b>La altura.</b> Un sismograma acelerado no tiene una nota precisa. Por eso aquí excita una cuerda virtual afinada con la tecla. El control va del ruido bruto, solo transportado, a la nota bien afinada.', '<b>Qué está ajustado:</b> los sonidos están filtrados (de 0,01 a 4,5 Hz) y su volumen está en parte igualado, para que se oigan las primeras ondas, muy débiles. El sismograma dibujado no está igualado; el del terremoto está suavizado en 8 segundos para resaltar las ondas lentas.', '<b>El mapa</b> está centrado en Idaho: la distancia al centro es la distancia real al terremoto. Círculo blanco: primeras ondas, según tiempos calculados (modelo iasp91). Círculo rojo: ondas superficiales, a unos 3,8 km/s.', `Datos: ${link(GEO + 'en', 'observatorio GEOSCOPE, IPGP y EOST')} (red G, ${DOI}), a través de EarthScope. Terremoto: USGS. Mapa: Natural Earth.`) },
};
const $ = i => document.getElementById(i), REDUCED = matchMedia('(prefers-reduced-motion:reduce)');
let t, code, api, cur = STATIONS.find(s => s.id === 'CLF'), amb = 'idaho', got = 0, failed = false, idle = true;
const recs = {}, drawn = {}, rec = () => cur.id + '.' + amb, fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const load = id => ({ load: id, loop: id.endsWith('calme'), x: recs[id] });
// ---- the sound file: a WAV holding all records one after the other, read as it arrives
const direct = u => { const x = new URL(u, location.href); if (/(^|\.)dropbox\.com$/.test(x.hostname)) { x.hostname = 'dl.dropboxusercontent.com'; x.searchParams.delete('dl'); x.searchParams.set('raw', '1'); } return x.href; };
const parts = STATIONS.flatMap(s => ['idaho', 'calme'].map(a => ({ id: s.id + '.' + a, o: s[a][0], n: s[a][1] }))), TOTAL = 44 + 2 * Math.max(...parts.map(p => p.o + p.n));
async function fetchSounds() {
  failed = false; got = 0;
  try {
    const r = await fetch(direct(document.body.dataset.sons)); if (!r.ok) throw r.status;
    const buf = new Uint8Array(TOTAL), rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      if (!got && String.fromCharCode(...value.slice(0, 4)) !== 'RIFF') throw 'format';
      buf.set(value.subarray(0, TOTAL - got), got); got = Math.min(TOTAL, got + value.length);
      for (const p of parts) if (!recs[p.id] && got >= 44 + 2 * (p.o + p.n)) {
        const v = new DataView(buf.buffer, 44 + 2 * p.o), x = recs[p.id] = new Float32Array(p.n);
        for (let i = 0; i < p.n; i++) x[i] = v.getInt16(2 * i, true) / 32000;
        if (p.id === rec()) { api.send(load(p.id)); draw(); }
      }
      facts();
    }
    if (got < TOTAL) throw 'short';
    document.body.dataset.ready = '1';
  } catch (e) { console.log('GEOSCOPE sounds:', e); failed = true; }
  facts();
}
// ---- station and mood
const xy = s => { const a = s.az * Math.PI / 180; return [s.deg * Math.sin(a), -s.deg * Math.cos(a)]; };
function facts() {
  $('facts').textContent = failed ? t.fail : !recs[rec()] ? fill(t.load, { p: Math.floor(100 * got / TOTAL) })
    : amb === 'idaho' ? fill(t.fi, { km: (Math.round(cur.deg * 111.19 / 100) * 100).toLocaleString(code), m: Math.floor(cur.first / 60), s: String(cur.first % 60).padStart(2, '0') }) : fill(t.fc, { id: cur.id });
}
function choose(s, a = amb) {
  cur = s; amb = a; $('sta').value = s.id;
  document.querySelectorAll('[data-s]').forEach(c => { const on = c.dataset.s === s.id; c.setAttribute('class', on ? 'st sel' : 'st'); c.setAttribute('r', on ? 7 : 4.5); });
  const [x, y] = xy(s), L = $('lab'), left = x > 90; L.textContent = s.id; L.setAttribute('x', x + (left ? -11 : 11)); L.setAttribute('y', y + 4); L.setAttribute('text-anchor', left ? 'end' : 'start');
  $('epi').style.display = a === 'calme' ? 'none' : ''; rings(-1); document.body.classList.toggle('calme', a === 'calme');
  if (recs[rec()]) api.send(load(rec()));
  api.send({ play: rec() }); facts(); draw();
}
// ---- wave fronts: s = seconds since the earthquake
function rings(s) {
  let p = 0; const A = [{ deg: 0, first: 0 }, ...STATIONS];
  if (s > 0) for (let i = 1; i < A.length; i++) if (s < A[i].first) { p = A[i - 1].deg + (A[i].deg - A[i - 1].deg) * (s - A[i - 1].first) / (A[i].first - A[i - 1].first); break; }
  const r = s > 0 ? s * 3.8 / 111.19 : 0;
  $('rp').setAttribute('r', REDUCED.matches ? 0 : p); $('rs').setAttribute('r', REDUCED.matches || r > 180 ? 0 : r);
}
// ---- seismogram
function trace(id) {                       // what is drawn: earthquake smoothed over 8 s, so that its long waves stand out of the noise
  const x = recs[id]; if (!x || !id.endsWith('idaho')) return x;
  if (drawn[id]) return drawn[id];
  const y = new Float32Array(x.length); let s = 0, m = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] - (i >= 80 ? x[i - 80] : 0); y[Math.max(0, i - 40)] = s; }
  for (const v of y) m = Math.max(m, Math.abs(v));
  return drawn[id] = y.map(v => v / m);
}
const base = document.createElement('canvas'), css = v => getComputedStyle(document.body).getPropertyValue(v);
function draw() {
  const cv = $('trace'), q = devicePixelRatio || 1, w = Math.round(cv.clientWidth * q), h = Math.round(cv.clientHeight * q), x = trace(rec());
  if (!w || !h) return;
  cv.width = base.width = w; cv.height = base.height = h;
  const b = base.getContext('2d'); b.strokeStyle = css('--ink'); b.lineWidth = q; b.beginPath();
  if (x) for (let i = 0; i < w; i++) {
    let lo = 1, hi = -1; for (let j = Math.floor(i * x.length / w); j < (i + 1) * x.length / w && j < x.length; j++) { if (x[j] < lo) lo = x[j]; if (x[j] > hi) hi = x[j]; }
    b.moveTo(i + .5, h / 2 - hi * h * .47 - q / 2); b.lineTo(i + .5, h / 2 - lo * h * .47 + q / 2);
  } else { b.moveTo(0, h / 2); b.lineTo(w, h / 2); }
  b.stroke(); head(-1);
}
function head(s) {
  const cv = $('trace'), g = cv.getContext('2d'), w = cv.width, h = cv.height, x = recs[rec()], q = devicePixelRatio || 1; g.clearRect(0, 0, w, h); if (base.width) g.drawImage(base, 0, 0);
  if (s >= 0 && x) { g.fillStyle = css('--shock'); g.fillRect(Math.min(1, s * 10 / x.length) * w - 2 * q, 0, 4 * q, h); }
}
Piano.add({
  id: 'geoscope', base: 48, engine: 'sources/geoscope-sound.js', processor: 'seismic', bank: 'GeoscopeBank', texts,
  html: `<a class="logo" href="${GEO}" target="_blank" rel="noopener" data-i18n-aria="geoscope.logo"><img src="sources/geoscope-logo.png" alt="" width="294" height="145"></a>
<svg id="map" viewBox="-184 -184 368 368" role="img" data-i18n-aria="geoscope.map"><circle r="180" fill="var(--deep)"/><path d="${LAND}" fill="var(--land)"/>
<circle class="s" id="rs" r="0"/><circle class="p" id="rp" r="0"/><g>${STATIONS.map(s => { const [x, y] = xy(s); return `<circle data-s="${s.id}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" class="st"/>`; }).join('')}</g>
<path id="epi" d="M0-8 2-2.5 8-2.5 3.2 1.2 5 7 0 3.4-5 7-3.2 1.2-8-2.5-2-2.5Z" fill="var(--shock)" stroke="#fff"/><text id="lab"></text></svg>
<div class="side"><div class="sta"><button class="t" id="prev" type="button" data-i18n-aria="geoscope.near">‹</button><select id="sta" data-i18n-aria="geoscope.station"></select><button class="t" id="next" type="button" data-i18n-aria="geoscope.far">›</button></div>
<p id="facts" role="status"></p><canvas id="trace" role="img" data-i18n-aria="geoscope.trace"></canvas>
<div class="ctl"><fieldset class="seg" data-i18n-aria="geoscope.mood"><label><input type="radio" name="amb" id="a1" value="idaho" checked><span data-i18n="geoscope.idaho"></span></label><label><input type="radio" name="amb" id="a2" value="calme"><span data-i18n="geoscope.calme"></span></label></fieldset>
<div class="tone"><label for="tone" data-i18n="geoscope.noise"></label><input type="range" id="tone" min="0" max="1" step="0.01" value="0.85" data-i18n-aria="geoscope.tone"><span data-i18n="geoscope.note"></span></div>
<button class="t" id="pedal" type="button" aria-pressed="false" data-i18n="geoscope.pedal"></button></div></div>`,
  mount(a) {
    api = a;
    $('sta').onchange = e => { choose(STATIONS.find(s => s.id === e.target.value)); e.target.blur(); };
    const step = d => choose(STATIONS[(STATIONS.indexOf(cur) + d + STATIONS.length) % STATIONS.length]);
    $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
    for (const i of ['a1', 'a2']) $(i).onchange = e => { choose(cur, e.target.value); e.target.blur(); };
    $('map').addEventListener('click', e => {             // nearest station to the finger
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('map').getScreenCTM().inverse());
      const d = s => Math.hypot(xy(s)[0] - p.x, xy(s)[1] - p.y), s = STATIONS.reduce((a, b) => d(b) < d(a) ? b : a); if (d(s) < 30) choose(s);
    });
    $('tone').addEventListener('input', e => api.send({ tone: +e.target.value }));
    $('pedal').onclick = () => { const v = $('pedal').getAttribute('aria-pressed') !== 'true'; $('pedal').setAttribute('aria-pressed', v); api.send({ pedal: v }); };
    this.seen = new ResizeObserver(draw); this.seen.observe($('trace'));
  },
  lang(texts, c) {
    const first = !t; t = texts; code = c; let R; try { R = new Intl.DisplayNames([c === 'zh' ? 'zh-Hant' : c], { type: 'region' }); } catch {}
    $('sta').innerHTML = STATIONS.map(s => `<option value="${s.id}">${s.id} · ${s.name}${R ? ', ' + R.of(s.country) : ''}</option>`).join('');
    document.querySelector('.logo').href = GEO + (c === 'fr' ? 'fr' : 'en');
    choose(cur); if (first) fetchSounds();
  },
  hello: () => [...(recs[rec()] ? [load(rec())] : []), { play: rec(), tone: +$('tone').value, pedal: $('pedal').getAttribute('aria-pressed') === 'true' }],
  meter(r) {
    if (r.id !== rec()) { if (!idle) { idle = true; head(-1); rings(-1); } return; }
    idle = false; head(r.t); if (amb === 'idaho') rings(cur.first - 8 + r.t);
  },
  press() { if (failed) fetchSounds(); },
  theme: draw,
});
}
