"use strict";
(function(){
const LANGS=[
["ko","한국어","Korean"],["en","English","English"],["it","Italiano","Italian"],["fr","Français","French"],["es","Español","Spanish"],["ar","العربية","Arabic",1],
["de","Deutsch","German"],["pt","Português","Portuguese"],["ru","Русский","Russian"],["ja","日本語","Japanese"],["zh","中文","Chinese"],["hi","हिन्दी","Hindi"],
["id","Bahasa Indonesia","Indonesian"],["vi","Tiếng Việt","Vietnamese"],["th","ไทย","Thai"],["tr","Türkçe","Turkish"],["nl","Nederlands","Dutch"],
["pl","Polski","Polish"],["uk","Українська","Ukrainian"],["fa","فارسی","Persian",1],["ur","اردو","Urdu",1],["bn","বাংলা","Bengali"],
["ta","தமிழ்","Tamil"],["te","తెలుగు","Telugu"],["sw","Kiswahili","Swahili"]
];
const RTL=new Set(LANGS.filter(x=>x[3]).map(x=>x[0]));
// [한국어, en, it, fr, es, ar, de, pt, ru, ja, zh]
const ROWS=[
["링크 모음","Link Collection","Raccolta di link","Collection de liens","Colección de enlaces","مجموعة الروابط","Link-Sammlung","Coleção de links","Сборник ссылок","リンク集","链接收藏"],
["체스 링크 모음","Chess Link Collection","Raccolta di link scacchistici","Collection de liens d’échecs","Colección de enlaces de ajedrez","مجموعة روابط الشطرنج","Schach-Link-Sammlung","Coleção de links de xadrez","Сборник шахматных ссылок","チェスリンク集","国际象棋链接收藏"],
["ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab","ChessLab"],
["체스 친선 매칭","Friendly Chess Matching","Abbinamento amichevole di scacchi","Appariement amical d’échecs","Emparejamiento amistoso de ajedrez","مطابقة شطرنج ودية","Freundschaftliches Schach-Matching","Pareamento amistoso de xadrez","Дружеский подбор соперника","親善チェスマッチング","友谊棋局匹配"],
["고수 클럽","Gosu Club","Gosu Club","Gosu Club","Gosu Club","نادي غوسو","Gosu Club","Gosu Club","Gosu Club","ゴスクラブ","高手俱乐部"],
["고수클럽","Gosu Club","Gosu Club","Gosu Club","Gosu Club","نادي غوسو","Gosu Club","Gosu Club","Gosu Club","ゴスクラブ","高手俱乐部"],
["홈","Home","Home","Accueil","Inicio","الرئيسية","Start","Início","Главная","ホーム","首页"],
["도구","Tools","Strumenti","Outils","Herramientas","الأدوات","Werkzeuge","Ferramentas","Инструменты","ツール","工具"],
["미니 게임","Mini Games","Mini giochi","Mini-jeux","Minijuegos","ألعاب مصغرة","Minispiele","Minijogos","Мини-игры","ミニゲーム","小游戏"],
["프리미엄","Premium","Premium","Premium","Premium","بريميوم","Premium","Premium","Премиум","プレミアム","高级会员"],
["설정","Settings","Impostazioni","Paramètres","Ajustes","الإعدادات","Einstellungen","Configurações","Настройки","設定","设置"],
["회원","Account","Account","Compte","Cuenta","الحساب","Konto","Conta","Аккаунт","アカウント","账户"],
["다크 모드","Dark mode","Modalità scura","Mode sombre","Modo oscuro","الوضع الداكن","Dunkelmodus","Modo escuro","Тёмная тема","ダークモード","深色模式"],
["라이트 모드","Light mode","Modalità chiara","Mode clair","Modo claro","الوضع الفاتح","Hellmodus","Modo claro","Светлая тема","ライトモード","浅色模式"],
["매칭 시스템","Matching","Abbinamento","Appariement","Emparejamiento","المطابقة","Matching","Pareamento","Подбор соперника","マッチング","匹配系统"],
["친선 매칭 시스템","Friendly Matching","Abbinamento amichevole","Appariement amical","Emparejamiento amistoso","مطابقة ودية","Freundschafts-Matching","Pareamento amistoso","Дружеский подбор","親善マッチング","友谊匹配"],
["행마법 카드 체스","Movement Card Chess","Scacchi con carte movimento","Échecs aux cartes de mouvement","Ajedrez con cartas de movimiento","شطرنج بطاقات الحركة","Bewegungskarten-Schach","Xadrez com cartas de movimento","Шахматы с картами ходов","行法カードチェス","走法卡牌国际象棋"],
["치팅 탐지","Cheating Detection","Rilevamento trucchi","Détection de triche","Detección de trampas","كشف الغش","Betrugserkennung","Detecção de trapaça","Выявление читерства","チート検出","作弊检测"],
["대회 일정","Tournaments","Tornei","Tournois","Torneos","البطولات","Turniere","Torneios","Турниры","大会日程","赛事日程"],
["분석 · 학습 · 훈련","Analysis · Learn · Train","Analisi · Studio · Allenamento","Analyse · Apprendre · S’entraîner","Análisis · Aprender · Entrenar","التحليل · التعلم · التدريب","Analyse · Lernen · Training","Análise · Aprender · Treinar","Анализ · Обучение · Тренировка","分析・学習・訓練","分析·学习·训练"],
["프리미엄 멤버십","Premium Membership","Abbonamento Premium","Abonnement Premium","Membresía Premium","عضوية بريميوم","Premium-Mitgliedschaft","Assinatura Premium","Премиум-подписка","プレミアム会員","高级会员"],
["앱으로 설치하기","Install the App","Installa l’app","Installer l’application","Instalar la app","تثبيت التطبيق","App installieren","Instalar o app","Установить приложение","アプリをインストール","安装应用"],
["분석 보드","Analysis Board","Scacchiera di analisi","Échiquier d’analyse","Tablero de análisis","لوحة التحليل","Analysebrett","Tabuleiro de análise","Доска анализа","分析ボード","分析棋盘"],
["봇 대국","Play vs Bot","Partita contro bot","Jouer contre un bot","Jugar contra un bot","اللعب ضد الروبوت","Gegen Bot spielen","Jogar contra bot","Игра с ботом","ボット対局","与机器人对弈"],
["학습","Learn","Studio","Apprendre","Aprender","التعلم","Lernen","Aprender","Обучение","学習","学习"],
["훈련","Training","Allenamento","Entraînement","Entrenamiento","التدريب","Training","Treino","Тренировка","訓練","训练"],
["상대 준비","Opponent Prep","Preparazione avversario","Préparation de l’adversaire","Preparación del rival","إعداد الخصم","Gegner-Vorbereitung","Preparação do oponente","Подготовка к сопернику","相手対策","对手准备"],
["오프닝 학습","Opening Lessons","Lezioni di apertura","Leçons d’ouverture","Lecciones de aperturas","دروس الافتتاح","Eröffnungslektionen","Lições de abertura","Уроки дебютов","オープニング学習","开局课程"],
["회원가입","Sign Up","Registrati","S’inscrire","Registrarse","إنشاء حساب","Registrieren","Cadastrar-se","Регистрация","会員登録","注册"],
["로그인","Log In","Accedi","Se connecter","Iniciar sesión","تسجيل الدخول","Anmelden","Entrar","Войти","ログイン","登录"],
["로그아웃","Log Out","Esci","Se déconnecter","Cerrar sesión","تسجيل الخروج","Abmelden","Sair","Выйти","ログアウト","退出"],
["언어","Language","Lingua","Langue","Idioma","اللغة","Sprache","Idioma","Язык","言語","语言"],
["언어 검색","Search language","Cerca lingua","Rechercher une langue","Buscar idioma","ابحث عن لغة","Sprache suchen","Buscar idioma","Поиск языка","言語を検索","搜索语言"],
["기본","Basic","Base","Base","Básico","الأساسي","Basis","Básico","Базовый","基本","基础"],
["무료","Free","Gratis","Gratuit","Gratis","مجاني","Kostenlos","Grátis","Бесплатно","無料","免费"],
["클럽 회원 50% 할인","50% off for club members","50% di sconto per i membri del club","50 % de réduction pour les membres du club","50% de descuento para miembros del club","خصم 50% لأعضاء النادي","50 % Rabatt für Clubmitglieder","50% de desconto para membros do clube","Скидка 50% для членов клуба","クラブ会員50%割引","俱乐部会员五折"],
["고수 클럽 가입하면 50% 할인","50% off when you join Gosu Club","50% di sconto iscrivendoti al Gosu Club","50 % de réduction en rejoignant Gosu Club","50% de descuento al unirte a Gosu Club","خصم 50% عند الانضمام إلى نادي غوسو","50 % Rabatt bei Beitritt zum Gosu Club","50% de desconto ao entrar no Gosu Club","Скидка 50% при вступлении в Gosu Club","ゴスクラブ加入で50%割引","加入高手俱乐部五折"],
["고수클럽 가입하면 50% 할인","50% off when you join Gosu Club","50% di sconto iscrivendoti al Gosu Club","50 % de réduction en rejoignant Gosu Club","50% de descuento al unirte a Gosu Club","خصم 50% عند الانضمام إلى نادي غوسو","50 % Rabatt bei Beitritt zum Gosu Club","50% de desconto ao entrar no Gosu Club","Скидка 50% при вступлении в Gosu Club","ゴスクラブ加入で50%割引","加入高手俱乐部五折"],
["기본 기능은 무료예요. 고수클럽 회원은 프리미엄 50% 할인예요.","Basic features are free. Gosu Club members get 50% off Premium.","Le funzioni base sono gratuite. I membri del Gosu Club hanno il 50% di sconto su Premium.","Les fonctions de base sont gratuites. Les membres de Gosu Club bénéficient de 50 % de réduction sur Premium.","Las funciones básicas son gratis. Los miembros de Gosu Club tienen 50% de descuento en Premium.","الميزات الأساسية مجانية. أعضاء نادي غوسو يحصلون على خصم 50% على بريميوم.","Basisfunktionen sind kostenlos. Gosu-Club-Mitglieder erhalten 50 % Rabatt auf Premium.","Os recursos básicos são grátis. Membros do Gosu Club têm 50% de desconto no Premium.","Базовые функции бесплатны. Члены Gosu Club получают скидку 50% на Премиум.","基本機能は無料です。ゴスクラブ会員はプレミアム50%割引です。","基础功能免费。高手俱乐部会员高级功能五折。"],
["고수 클럽 가입하기","Join Gosu Club","Iscriviti al Gosu Club","Rejoindre Gosu Club","Unirse a Gosu Club","انضم إلى نادي غوسو","Gosu Club beitreten","Entrar no Gosu Club","Вступить в Gosu Club","ゴスクラブに加入","加入高手俱乐部"],
["클럽 가입하기","Join the Club","Iscriviti al club","Rejoindre le club","Unirse al club","انضم إلى النادي","Club beitreten","Entrar no clube","Вступить в клуб","クラブに加入","加入俱乐部"],
["매칭 시작하기","Start Matching","Inizia abbinamento","Commencer l’appariement","Empezar emparejamiento","ابدأ المطابقة","Matching starten","Iniciar pareamento","Начать подбор","マッチング開始","开始匹配"],
["플레이하기","Play","Gioca","Jouer","Jugar","العب","Spielen","Jogar","Играть","プレイ","开始游戏"],
["탐지 시작하기","Start Detection","Inizia rilevamento","Commencer la détection","Empezar detección","ابدأ الكشف","Erkennung starten","Iniciar detecção","Начать проверку","検出開始","开始检测"],
["AI 코치 심층 분석","Deep AI Coach Analysis","Analisi approfondita del coach AI","Analyse approfondie du coach IA","Análisis profundo del entrenador IA","تحليل عميق من مدرب الذكاء الاصطناعي","Tiefenanalyse des KI-Coaches","Análise profunda do treinador IA","Глубокий анализ ИИ-тренера","AIコーチ深層分析","AI教练深度分析"],
["체스닷컴 통찰 대시보드","Chess.com Insights Dashboard","Dashboard approfondimenti Chess.com","Tableau d’analyses Chess.com","Panel de estadísticas de Chess.com","لوحة رؤى Chess.com","Chess.com-Insights-Dashboard","Painel de insights do Chess.com","Панель статистики Chess.com","Chess.comインサイト","Chess.com洞察面板"],
["체스닷컴 통찰","Chess.com Insights","Approfondimenti Chess.com","Analyses Chess.com","Estadísticas de Chess.com","رؤى Chess.com","Chess.com-Insights","Insights do Chess.com","Статистика Chess.com","Chess.comインサイト","Chess.com洞察"],
["프리미엄 게임 리뷰","Premium Game Review","Revisione Premium della partita","Revue Premium de la partie","Revisión Premium de la partida","مراجعة بريميوم للمباراة","Premium-Spielanalyse","Revisão Premium da partida","Премиум-разбор партии","プレミアムゲームレビュー","高级对局复盘"],
["상대 준비 상세 보고서","Detailed Opponent Report","Rapporto dettagliato sull’avversario","Rapport détaillé sur l’adversaire","Informe detallado del rival","تقرير مفصل عن الخصم","Detaillierter Gegnerbericht","Relatório detalhado do oponente","Подробный отчёт о сопернике","相手対策詳細レポート","对手详细报告"],
["치팅 감지 상세 보고서","Detailed Cheating Report","Rapporto dettagliato sui trucchi","Rapport détaillé de triche","Informe detallado de trampas","تقرير مفصل عن الغش","Detaillierter Betrugsbericht","Relatório detalhado de trapaça","Подробный отчёт о читерстве","チート検出詳細レポート","作弊检测详细报告"],
["프리미엄 배지","Premium Badge","Badge Premium","Badge Premium","Insignia Premium","شارة بريميوم","Premium-Abzeichen","Distintivo Premium","Премиум-значок","プレミアムバッジ","高级徽章"],
["환불 정책","Refund Policy","Politica di rimborso","Politique de remboursement","Política de reembolso","سياسة الاسترداد","Rückerstattungsrichtlinie","Política de reembolso","Политика возврата","返金ポリシー","退款政策"],
["결제 준비 중","Payment Coming Soon","Pagamenti in arrivo","Paiement bientôt disponible","Pago próximamente","الدفع قريبًا","Zahlung bald verfügbar","Pagamento em breve","Оплата скоро","決済準備中","支付即将开放"],
["기본 요약 보기","View Basic Summary","Vedi riepilogo base","Voir le résumé de base","Ver resumen básico","عرض الملخص الأساسي","Basiszusammenfassung ansehen","Ver resumo básico","Базовая сводка","基本概要を見る","查看基础摘要"],
["프리미엄 상세 통찰","Premium Detailed Insights","Approfondimenti Premium dettagliati","Analyses Premium détaillées","Estadísticas Premium detalladas","رؤى بريميوم مفصلة","Detaillierte Premium-Insights","Insights Premium detalhados","Подробная премиум-статистика","プレミアム詳細インサイト","高级详细洞察"],
["게임 리뷰 시작","Start Game Review","Inizia revisione partita","Commencer la revue","Iniciar revisión","ابدأ مراجعة المباراة","Spielanalyse starten","Iniciar revisão","Начать разбор","ゲームレビュー開始","开始复盘"],
["취소","Cancel","Annulla","Annuler","Cancelar","إلغاء","Abbrechen","Cancelar","Отмена","キャンセル","取消"],
["분석 취소","Cancel Analysis","Annulla analisi","Annuler l’analyse","Cancelar análisis","إلغاء التحليل","Analyse abbrechen","Cancelar análise","Отменить анализ","分析をキャンセル","取消分析"],
["체스닷컴 아이디","Chess.com Username","Nome utente Chess.com","Nom d’utilisateur Chess.com","Usuario de Chess.com","اسم مستخدم Chess.com","Chess.com-Benutzername","Usuário do Chess.com","Имя пользователя Chess.com","Chess.comユーザー名","Chess.com用户名"],
["닉네임","Nickname","Nickname","Pseudo","Apodo","الاسم المستعار","Spitzname","Apelido","Никнейм","ニックネーム","昵称"],
["비밀번호","Password","Password","Mot de passe","Contraseña","كلمة المرور","Passwort","Senha","Пароль","パスワード","密码"],
["매칭 신청","Match Request","Richiesta di abbinamento","Demande d’appariement","Solicitud de emparejamiento","طلب مطابقة","Matching-Anfrage","Solicitação de pareamento","Заявка на подбор","マッチング申請","匹配申请"],
["매칭 신청하기","Request a Match","Richiedi abbinamento","Demander un appariement","Solicitar emparejamiento","اطلب مطابقة","Match anfragen","Solicitar pareamento","Запросить подбор","マッチングを申請","申请匹配"],
["대기열","Queue","Coda","File d’attente","Cola","قائمة الانتظار","Warteschlange","Fila","Очередь","待機列","等待队列"],
["진행 중 매칭","Active Matches","Abbinamenti in corso","Appariements en cours","Emparejamientos activos","المطابقات الجارية","Aktive Matches","Pareamentos ativos","Текущие матчи","進行中マッチング","进行中的匹配"],
["대기 중 퍼즐","Waiting Puzzle","Puzzle in attesa","Puzzle en attente","Puzle mientras esperas","لغز أثناء الانتظار","Puzzle beim Warten","Puzzle enquanto espera","Пазл в ожидании","待機中パズル","等待时谜题"],
["힌트","Hint","Suggerimento","Indice","Pista","تلميح","Hinweis","Dica","Подсказка","ヒント","提示"],
["정답 보기","Show Solution","Mostra soluzione","Voir la solution","Ver solución","عرض الحل","Lösung zeigen","Ver solução","Показать решение","答えを見る","查看答案"],
["다음 퍼즐","Next Puzzle","Prossimo puzzle","Puzzle suivant","Siguiente puzle","اللغز التالي","Nächstes Puzzle","Próximo puzzle","Следующий пазл","次のパズル","下一题"],
["기보","Game Record","Partita","Partie","Partida","سجل المباراة","Partie","Registro da partida","Запись партии","棋譜","棋谱"],
["사건 준비 중","Preparing Case","Preparazione caso","Préparation du dossier","Preparando caso","تحضير القضية","Fall wird vorbereitet","Preparando caso","Подготовка дела","事件準備中","案件准备中"],
["백","White","Bianco","Blancs","Blancas","الأبيض","Weiß","Brancas","Белые","白","白方"],
["흑","Black","Nero","Noirs","Negras","الأسود","Schwarz","Pretas","Чёрные","黒","黑方"],
["승","Win","Vittoria","Victoire","Victoria","فوز","Sieg","Vitória","Победа","勝","胜"],
["무","Draw","Patta","Nulle","Tablas","تعادل","Remis","Empate","Ничья","分","和"],
["고수","Gosu","Gosu","Gosu","Gosu","غوسو","Gosu","Gosu","Gosu","ゴス","高手"],
["클럽","Club","Club","Club","Club","النادي","Club","Clube","Клуб","クラブ","俱乐部"],
["클럽 회원 50% 할인 · 비회원 월","50% off for club members · Non-members monthly","50% di sconto per i membri · Non membri al mese","50 % de réduction pour les membres · Non-membres par mois","50% de descuento para miembros · No miembros al mes","خصم 50% للأعضاء · غير الأعضاء شهريًا","50 % Rabatt für Mitglieder · Nichtmitglieder monatlich","50% de desconto para membros · Não membros por mês","Скидка 50% для членов · Нечленам в месяц","クラブ会員50%割引・非会員月額","俱乐部会员五折·非会员每月"],
["기존 기본 기능은 그대로 무료예요. 고수클럽 회원은 프리미엄 50% 할인예요. 비회원은 월","Existing basic features stay free. Gosu Club members get 50% off Premium. Non-members pay monthly","Le funzioni base esistenti restano gratuite. I membri del Gosu Club hanno il 50% di sconto su Premium. I non membri pagano al mese","Les fonctions de base restent gratuites. Les membres de Gosu Club bénéficient de 50 % de réduction sur Premium. Les non-membres paient par mois","Las funciones básicas siguen gratis. Los miembros de Gosu Club tienen 50% de descuento en Premium. Los no miembros pagan al mes","تبقى الميزات الأساسية مجانية. أعضاء نادي غوسو يحصلون على خصم 50% على بريميوم. غير الأعضاء يدفعون شهريًا","Bestehende Basisfunktionen bleiben kostenlos. Gosu-Club-Mitglieder erhalten 50 % Rabatt auf Premium. Nichtmitglieder zahlen monatlich","Os recursos básicos continuam grátis. Membros do Gosu Club têm 50% de desconto no Premium. Não membros pagam por mês","Базовые функции остаются бесплатными. Члены Gosu Club получают скидку 50% на Премиум. Нечлены платят в месяц","既存の基本機能は無料のままです。ゴスクラブ会員はプレミアム50%割引です。非会員は月額","现有基础功能保持免费。高手俱乐部会员高级功能五折。非会员每月"],
["분석 보드와 AI 코치부터 레이팅·스타일별 봇 대국, 오프닝 학습, 퍼즐 훈련, 레이팅 조회까지 한곳에 모았어요. 기본 기능은 무료이고, 고수클럽 회원은 프리미엄 50% 할인입니다. 비회원은 월","Analysis board, AI coach, rating/style bots, opening lessons, puzzle training and rating lookup in one place. Basic features are free, Gosu Club members get 50% off Premium, and non-members pay monthly","Scacchiera di analisi, coach AI, bot per rating e stile, lezioni di apertura, puzzle e rating in un unico posto. Le funzioni base sono gratuite, i membri Gosu Club hanno il 50% di sconto su Premium e i non membri pagano al mese","Échiquier d’analyse, coach IA, bots par niveau et style, leçons d’ouverture, puzzles et classements au même endroit. Les fonctions de base sont gratuites, les membres Gosu Club bénéficient de 50 % de réduction sur Premium et les non-membres paient par mois","Tablero de análisis, entrenador IA, bots por nivel y estilo, aperturas, puzles y ratings en un solo lugar. Lo básico es gratis, los miembros de Gosu Club tienen 50% de descuento en Premium y los no miembros pagan al mes","لوحة التحليل ومدرب الذكاء الاصطناعي وروبوتات حسب التصنيف والأسلوب ودروس الافتتاح والألغاز والتصنيفات في مكان واحد. الأساسيات مجانية وأعضاء نادي غوسو يحصلون على خصم 50% على بريميوم وغير الأعضاء يدفعون شهريًا","Analysebrett, KI-Coach, Bots nach Rating und Stil, Eröffnungslektionen, Puzzles und Rating-Suche an einem Ort. Basis ist kostenlos, Gosu-Club-Mitglieder erhalten 50 % Rabatt auf Premium, Nichtmitglieder zahlen monatlich","Tabuleiro de análise, treinador IA, bots por rating e estilo, aberturas, puzzles e ratings em um só lugar. O básico é grátis, membros do Gosu Club têm 50% de desconto no Premium e não membros pagam por mês","Доска анализа, ИИ-тренер, боты по рейтингу и стилю, дебюты, пазлы и рейтинги в одном месте. Базовое бесплатно, членам Gosu Club скидка 50% на Премиум, нечлены платят в месяц","分析ボード、AIコーチ、レーティング・スタイル別ボット、オープニング学習、パズル訓練、レーティング照会をまとめました。基本機能は無料、ゴスクラブ会員はプレミアム50%割引、非会員は月額","分析棋盘、AI教练、按等级和风格的机器人、开局课程、谜题训练和等级查询都在一处。基础功能免费，高手俱乐部会员高级功能五折，非会员每月"],
["체스닷컴 공개 대국을 자체 계산해 정확도 추세, 오프닝·색상·시간 컨트롤별 성적, 블런더 패턴, 시간 사용, 레이팅 변화와 강점·약점을 보여 줘요.","We calculate from public Chess.com games: accuracy trend, opening/color/time-control results, blunder patterns, time use, rating change, strengths and weaknesses.","Calcoliamo dalle partite pubbliche Chess.com: andamento precisione, risultati per apertura/colore/controllo del tempo, pattern di errori, uso del tempo, variazione rating, punti di forza e debolezza.","Nous calculons à partir des parties publiques Chess.com : précision, résultats par ouverture/couleur/cadence, erreurs, temps, classement, forces et faiblesses.","Calculamos desde partidas públicas de Chess.com: precisión, resultados por apertura/color/ritmo, errores, tiempo, rating, fortalezas y debilidades.","نحسب من مباريات Chess.com العامة: اتجاه الدقة ونتائج الافتتاح واللون والوقت وأنماط الأخطاء واستخدام الوقت وتغير التصنيف ونقاط القوة والضعف.","Wir berechnen aus öffentlichen Chess.com-Partien: Genauigkeit, Ergebnisse nach Eröffnung/Farbe/Zeitkontrolle, Fehler-Muster, Zeitnutzung, Rating-Veränderung, Stärken und Schwächen.","Calculamos a partir de partidas públicas do Chess.com: precisão, resultados por abertura/cor/controle de tempo, erros, uso do tempo, rating, forças e fraquezas.","Считаем по публичным партиям Chess.com: точность, результаты по дебютам/цвету/контролю, ошибки, время, рейтинг, сильные и слабые стороны.","Chess.com公開対局から正確度推移、オープニング・色・時間管理別成績、ブランダーパターン、時間使用、レーティング変化、強みと弱みを計算します。","根据 Chess.com 公开对局计算准确率趋势、开局/颜色/时限成绩、失误模式、用时、等级变化和强弱项。"],
["PGN을 붙여넣으면 Stockfish 평가로 수마다 분류하고 정확도, 평가 그래프, 핵심 장면, 최선수와 이유를 보여 줘요. 보상 있는 희생이나 유일한 승부수처럼 엄격한 기준을 통과한 수만","Paste a PGN to classify every move with Stockfish, see accuracy, an evaluation graph, key moments, best moves and reasons. Only moves passing a strict standard, such as a compensated sacrifice or decisive winning move, are marked","Incolla un PGN per classificare ogni mossa con Stockfish e vedere precisione, grafico di valutazione, momenti chiave, mosse migliori e motivi. Solo mosse con standard rigoroso, come sacrifici compensati o mosse decisive, sono segnate","Collez un PGN pour classer chaque coup avec Stockfish et voir précision, graphique, moments clés, meilleurs coups et raisons. Seuls les coups passant un critère strict sont marqués","Pega un PGN para clasificar cada jugada con Stockfish y ver precisión, gráfico, momentos clave, mejores jugadas y motivos. Solo se marcan jugadas con un criterio estricto","الصق PGN لتصنيف كل نقلة باستخدام Stockfish ورؤية الدقة ورسم التقييم واللحظات الأساسية وأفضل النقلات والأسباب. تُعلَّم فقط النقلات التي تجتاز معيارًا صارمًا","PGN einfügen, um jeden Zug mit Stockfish zu klassifizieren und Genauigkeit, Bewertungskurve, Schlüsselmomente, beste Züge und Gründe zu sehen. Nur Züge mit strengem Kriterium werden markiert","Cole um PGN para classificar cada lance com Stockfish e ver precisão, gráfico, momentos-chave, melhores lances e motivos. Só lances com critério rigoroso são marcados","Вставьте PGN, чтобы классифицировать каждый ход Stockfish и увидеть точность, график, ключевые моменты, лучшие ходы и причины. Отмечаются только ходы по строгому критерию","PGNを貼るとStockfishで各手を分類し、正確度、評価グラフ、重要場面、最善手と理由を表示します。厳格な基準を通った手だけを","粘贴 PGN 后用 Stockfish 分类每一步，显示准确率、评估图、关键局面、最佳着法和理由。只有通过严格标准的着法才标记为"],
["로그인하면 내 프리미엄 상태를 확인할 수 있어요. 기본 기능은 로그인 없이도 무료로 쓸 수 있어요.","Log in to check your Premium status. Basic features are free without logging in.","Accedi per controllare lo stato Premium. Le funzioni base sono gratuite senza accesso.","Connectez-vous pour vérifier votre statut Premium. Les fonctions de base sont gratuites sans connexion.","Inicia sesión para ver tu estado Premium. Lo básico es gratis sin iniciar sesión.","سجل الدخول للتحقق من حالة بريميوم. الميزات الأساسية مجانية دون تسجيل الدخول.","Melde dich an, um deinen Premium-Status zu prüfen. Basisfunktionen sind ohne Anmeldung kostenlos.","Entre para ver seu status Premium. O básico é grátis sem login.","Войдите, чтобы проверить статус Премиум. Базовые функции бесплатны без входа.","ログインするとプレミアム状態を確認できます。基本機能はログインなしでも無料です。","登录后可查看高级会员状态。基础功能无需登录也免费。"],
["패","Loss","Sconfitta","Défaite","Derrota","خسارة","Niederlage","Derrota","Поражение","負","负"]
];
const EXTRA_KEYS=["홈","도구","미니 게임","프리미엄","설정","회원","다크 모드","라이트 모드","매칭 시스템","분석 · 학습 · 훈련","프리미엄 멤버십","분석 보드","봇 대국","학습","훈련","상대 준비","로그인","회원가입","언어","언어 검색","무료","클럽 회원 50% 할인","고수 클럽 가입하면 50% 할인","환불 정책","결제 준비 중","취소","체스닷컴 아이디","닉네임","비밀번호","대기열","힌트","다음 퍼즐","백","흑"];
const EXTRA={
hi:["होम","टूल","मिनी गेम","प्रीमियम","सेटिंग","खाता","डार्क मोड","लाइट मोड","मैचिंग","विश्लेषण · सीखें · प्रशिक्षण","प्रीमियम सदस्यता","विश्लेषण बोर्ड","बॉट से खेलें","सीखें","प्रशिक्षण","प्रतिद्वंद्वी तैयारी","लॉग इन","साइन अप","भाषा","भाषा खोजें","मुफ़्त","क्लब सदस्यों को 50% छूट","Gosu Club से जुड़ने पर 50% छूट","रिफंड नीति","भुगतान जल्द आ रहा है","रद्द करें","Chess.com उपयोगकर्ता नाम","उपनाम","पासवर्ड","कतार","संकेत","अगली पहेली","सफ़ेद","काला"],
id:["Beranda","Alat","Mini Game","Premium","Pengaturan","Akun","Mode gelap","Mode terang","Pencocokan","Analisis · Belajar · Latihan","Keanggotaan Premium","Papan analisis","Main vs Bot","Belajar","Latihan","Persiapan lawan","Masuk","Daftar","Bahasa","Cari bahasa","Gratis","Diskon 50% untuk anggota klub","Diskon 50% saat bergabung dengan Gosu Club","Kebijakan pengembalian dana","Pembayaran segera hadir","Batal","Nama pengguna Chess.com","Nama panggilan","Kata sandi","Antrean","Petunjuk","Puzzle berikutnya","Putih","Hitam"],
vi:["Trang chủ","Công cụ","Trò chơi nhỏ","Premium","Cài đặt","Tài khoản","Chế độ tối","Chế độ sáng","Ghép trận","Phân tích · Học · Luyện tập","Thành viên Premium","Bàn phân tích","Đấu với bot","Học","Luyện tập","Chuẩn bị đối thủ","Đăng nhập","Đăng ký","Ngôn ngữ","Tìm ngôn ngữ","Miễn phí","Giảm 50% cho thành viên câu lạc bộ","Giảm 50% khi tham gia Gosu Club","Chính sách hoàn tiền","Thanh toán sắp ra mắt","Hủy","Tên người dùng Chess.com","Biệt danh","Mật khẩu","Hàng đợi","Gợi ý","Câu đố tiếp theo","Trắng","Đen"],
th:["หน้าแรก","เครื่องมือ","มินิเกม","พรีเมียม","การตั้งค่า","บัญชี","โหมดมืด","โหมดสว่าง","การจับคู่","วิเคราะห์ · เรียนรู้ · ฝึก","สมาชิกพรีเมียม","กระดานวิเคราะห์","เล่นกับบอท","เรียนรู้","ฝึก","เตรียมคู่แข่ง","เข้าสู่ระบบ","สมัคร","ภาษา","ค้นหาภาษา","ฟรี","สมาชิกชมรมลด 50%","ลด 50% เมื่อเข้าร่วม Gosu Club","นโยบายคืนเงิน","การชำระเงินเร็ว ๆ นี้","ยกเลิก","ชื่อผู้ใช้ Chess.com","ชื่อเล่น","รหัสผ่าน","คิว","คำใบ้","ปริศนาถัดไป","ขาว","ดำ"],
tr:["Ana sayfa","Araçlar","Mini Oyunlar","Premium","Ayarlar","Hesap","Koyu mod","Açık mod","Eşleştirme","Analiz · Öğren · Antrenman","Premium Üyelik","Analiz tahtası","Botla oyna","Öğren","Antrenman","Rakip hazırlığı","Giriş yap","Kaydol","Dil","Dil ara","Ücretsiz","Kulüp üyelerine %50 indirim","Gosu Club'a katılınca %50 indirim","İade politikası","Ödeme yakında","İptal","Chess.com kullanıcı adı","Takma ad","Şifre","Kuyruk","İpucu","Sonraki bulmaca","Beyaz","Siyah"],
nl:["Home","Tools","Minigames","Premium","Instellingen","Account","Donkere modus","Lichte modus","Matching","Analyse · Leren · Trainen","Premium-lidmaatschap","Analysebord","Tegen bot spelen","Leren","Training","Tegenstander voorbereiden","Inloggen","Registreren","Taal","Taal zoeken","Gratis","50% korting voor clubleden","50% korting bij lid worden van Gosu Club","Terugbetalingsbeleid","Betaling binnenkort","Annuleren","Chess.com-gebruikersnaam","Bijnaam","Wachtwoord","Wachtrij","Hint","Volgende puzzel","Wit","Zwart"],
pl:["Strona główna","Narzędzia","Minigry","Premium","Ustawienia","Konto","Tryb ciemny","Tryb jasny","Dobieranie","Analiza · Nauka · Trening","Członkostwo Premium","Szachownica analizy","Gra z botem","Nauka","Trening","Przygotowanie przeciwnika","Zaloguj się","Zarejestruj się","Język","Szukaj języka","Za darmo","Za darmo dla członków klubu","Za darmo po dołączeniu do Gosu Club","Polityka zwrotów","Płatność wkrótce","Anuluj","Nazwa użytkownika Chess.com","Pseudonim","Hasło","Kolejka","Wskazówka","Następna zagadka","Białe","Czarne"],
uk:["Головна","Інструменти","Міні-ігри","Преміум","Налаштування","Акаунт","Темна тема","Світла тема","Підбір суперника","Аналіз · Навчання · Тренування","Преміум-підписка","Дошка аналізу","Гра з ботом","Навчання","Тренування","Підготовка до суперника","Увійти","Зареєструватися","Мова","Пошук мови","Безкоштовно","Безкоштовно для членів клубу","Безкоштовно при вступі до Gosu Club","Політика повернення","Оплата скоро","Скасувати","Ім’я користувача Chess.com","Псевдонім","Пароль","Черга","Підказка","Наступна задача","Білі","Чорні"],
fa:["خانه","ابزارها","بازی‌های کوچک","پریمیوم","تنظیمات","حساب","حالت تیره","حالت روشن","تطبیق","تحلیل · یادگیری · تمرین","عضویت پریمیوم","صفحه تحلیل","بازی با ربات","یادگیری","تمرین","آماده‌سازی حریف","ورود","ثبت‌نام","زبان","جستجوی زبان","رایگان","رایگان برای اعضای باشگاه","با پیوستن به Gosu Club رایگان","سیاست بازپرداخت","پرداخت به‌زودی","لغو","نام کاربری Chess.com","نام مستعار","گذرواژه","صف","راهنما","معمای بعدی","سفید","سیاه"],
ur:["ہوم","ٹولز","منی گیمز","پریمیم","ترتیبات","اکاؤنٹ","ڈارک موڈ","لائٹ موڈ","میچنگ","تجزیہ · سیکھیں · تربیت","پریمیم رکنیت","تجزیہ بورڈ","بوٹ سے کھیلیں","سیکھیں","تربیت","حریف کی تیاری","لاگ ان","سائن اپ","زبان","زبان تلاش کریں","مفت","کلب ممبران کے لیے مفت","Gosu Club میں شامل ہونے پر مفت","رقم واپسی کی پالیسی","ادائیگی جلد آ رہی ہے","منسوخ کریں","Chess.com صارف نام","عرفی نام","پاس ورڈ","قطار","اشارہ","اگلی پہیلی","سفید","سیاہ"],
bn:["হোম","টুল","মিনি গেম","প্রিমিয়াম","সেটিংস","অ্যাকাউন্ট","ডার্ক মোড","লাইট মোড","ম্যাচিং","বিশ্লেষণ · শিখুন · অনুশীলন","প্রিমিয়াম সদস্যপদ","বিশ্লেষণ বোর্ড","বটের সঙ্গে খেলুন","শিখুন","অনুশীলন","প্রতিপক্ষ প্রস্তুতি","লগ ইন","সাইন আপ","ভাষা","ভাষা খুঁজুন","ফ্রি","ক্লাব সদস্যদের জন্য ফ্রি","Gosu Club-এ যোগ দিলে ফ্রি","ফেরত নীতি","পেমেন্ট শীঘ্রই আসছে","বাতিল","Chess.com ব্যবহারকারীর নাম","ডাকনাম","পাসওয়ার্ড","সারি","ইঙ্গিত","পরের ধাঁধা","সাদা","কালো"],
ta:["முகப்பு","கருவிகள்","சிறு விளையாட்டுகள்","பிரீமியம்","அமைப்புகள்","கணக்கு","இருண்ட பயன்முறை","வெளிச்ச பயன்முறை","பொருத்தம்","பகுப்பாய்வு · கற்றல் · பயிற்சி","பிரீமியம் உறுப்பினர்","பகுப்பாய்வு பலகை","பாட்டுடன் விளையாடு","கற்றல்","பயிற்சி","எதிராளி தயாரிப்பு","உள்நுழை","பதிவு செய்","மொழி","மொழியைத் தேடு","இலவசம்","கிளப் உறுப்பினர்களுக்கு இலவசம்","Gosu Club-இல் சேர்ந்தால் இலவசம்","பணத்தைத் திரும்பப் பெறும் கொள்கை","கட்டணம் விரைவில்","ரத்து செய்","Chess.com பயனர் பெயர்","புனைபெயர்","கடவுச்சொல்","வரிசை","குறிப்பு","அடுத்த புதிர்","வெள்ளை","கருப்பு"],
te:["హోమ్","సాధనాలు","మినీ గేమ్‌లు","ప్రీమియం","సెట్టింగ్‌లు","ఖాతా","డార్క్ మోడ్","లైట్ మోడ్","మ్యాచింగ్","విశ్లేషణ · నేర్చుకోండి · శిక్షణ","ప్రీమియం సభ్యత్వం","విశ్లేషణ బోర్డు","బాట్‌తో ఆడండి","నేర్చుకోండి","శిక్షణ","ప్రత్యర్థి సిద్ధత","లాగిన్","సైన్ అప్","భాష","భాషను వెతకండి","ఉచితం","క్లబ్ సభ్యులకు ఉచితం","Gosu Clubలో చేరితే ఉచితం","వాపసు విధానం","చెల్లింపు త్వరలో","రద్దు చేయి","Chess.com వినియోగదారు పేరు","మారుపేరు","పాస్‌వర్డ్","వరుస","సూచన","తదుపరి పజిల్","తెలుపు","నలుపు"],
sw:["Nyumbani","Zana","Michezo Midogo","Premium","Mipangilio","Akaunti","Hali ya giza","Hali ya mwanga","Kupatanisha","Uchambuzi · Jifunze · Fanya mazoezi","Uanachama wa Premium","Ubao wa uchambuzi","Cheza na bot","Jifunze","Mazoezi","Maandalizi ya mpinzani","Ingia","Jisajili","Lugha","Tafuta lugha","Bure","Bure kwa wanachama wa klabu","Bure unapojiunga na Gosu Club","Sera ya kurejesha pesa","Malipo yanakuja hivi karibuni","Ghairi","Jina la mtumiaji Chess.com","Jina la utani","Nenosiri","Foleni","Kidokezo","Fumbo linalofuata","Nyeupe","Nyeusi"]
};
const LANG_INDEX={en:1,it:2,fr:3,es:4,ar:5,de:6,pt:7,ru:8,ja:9,zh:10};
let lang=localStorage.getItem("gosu-lang")||"ko";
if(!LANGS.some(x=>x[0]===lang))lang="ko";
const originals=new WeakMap();
const remoteCacheKey=()=>"gosu-translations-"+lang;
let remoteCache={};try{remoteCache=JSON.parse(localStorage.getItem(remoteCacheKey())||"{}");}catch(e){remoteCache={};}
const remoteQueue=new Set();let remoteTimer=null,remoteBusy=false;
function queueRemote(text){
 if(lang==="ko"||!/[가-힣]/.test(text)||remoteCache[text])return;
 remoteQueue.add(text);clearTimeout(remoteTimer);remoteTimer=setTimeout(flushRemote,120);
}
async function flushRemote(){
 if(remoteBusy||!remoteQueue.size)return;remoteBusy=true;
 const requestLang=lang;const texts=[...remoteQueue].slice(0,40);texts.forEach(t=>remoteQueue.delete(t));
 try{
  const r=await fetch("https://chesslab.khskhs1217.workers.dev/api/translate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lang:requestLang,texts})});
  const d=await r.json();
  if(r.ok&&Array.isArray(d.translations)){
   if(lang===requestLang){texts.forEach((t,i)=>{if(d.translations[i])remoteCache[t]=d.translations[i];});
   try{localStorage.setItem("gosu-translations-"+requestLang,JSON.stringify(remoteCache));}catch(e){}}
   if(lang===requestLang){translateNode(document.body);translateTitle();}
  }
 }catch(e){}
 remoteBusy=false;if(remoteQueue.size)flushRemote();
}
function translateTitle(){
 if(!document.documentElement.dataset.gosuTitle)document.documentElement.dataset.gosuTitle=document.title;
 document.title=translateText(document.documentElement.dataset.gosuTitle);
}

function translateText(text){
 if(lang==="ko")return text;
 const trimmed=text.trim();if(!trimmed)return text;
 if(remoteCache[trimmed])return text.replace(trimmed,remoteCache[trimmed]);
 let out=trimmed;
 const idx=LANG_INDEX[lang];
 if(idx){
  const exact=ROWS.find(r=>r[0]===trimmed);
  if(exact)out=exact[idx]||exact[1];
  else{
   out=trimmed;
   [...ROWS].sort((a,b)=>b[0].length-a[0].length).forEach(r=>{if(out.includes(r[0]))out=out.split(r[0]).join(r[idx]||r[1]);});
  }
 }else if(EXTRA[lang]){
  const exactIndex=EXTRA_KEYS.indexOf(trimmed);
  if(exactIndex>=0)out=EXTRA[lang][exactIndex];
  else{
   const enRow=ROWS.find(r=>r[0]===trimmed);
   if(enRow)out=enRow[1];
   else{
    out=trimmed;
    EXTRA_KEYS.map((k,i)=>[k,EXTRA[lang][i]]).sort((a,b)=>b[0].length-a[0].length).forEach(([k,v])=>{if(out.includes(k))out=out.split(k).join(v);});
    [...ROWS].sort((a,b)=>b[0].length-a[0].length).forEach(r=>{if(out.includes(r[0]))out=out.split(r[0]).join(r[1]);});
   }
  }
 }
 if(/[가-힣]/.test(out))queueRemote(trimmed);
 return text.replace(trimmed,out);
}
function shouldSkip(node){
 const el=node.parentElement;if(!el)return true;
 return !!el.closest("script,style,textarea,.board,.pzBoard,.sq,.coord,.gosu-lang-wrap,.msg,[data-no-translate]");
}
function translateNode(node){
 if(node.nodeType===3){
  if(shouldSkip(node))return;
  if(!originals.has(node))originals.set(node,node.nodeValue);
  const next=translateText(originals.get(node));
  if(node.nodeValue!==next)node.nodeValue=next;
  return;
 }
 if(node.nodeType!==1)return;
 if(node.matches&&node.matches("script,style,textarea,.board,.pzBoard"))return;
 ["placeholder","title","aria-label"].forEach(attr=>{
  if(node.hasAttribute&&node.hasAttribute(attr)){
   const key="gosuOrig"+attr.replace("-","");
   if(!node.dataset[key])node.dataset[key]=node.getAttribute(attr);
   node.setAttribute(attr,translateText(node.dataset[key]));
  }
 });
 node.childNodes.forEach(translateNode);
}
function applyLanguage(next){
 lang=LANGS.some(x=>x[0]===next)?next:"ko";
 localStorage.setItem("gosu-lang",lang);
 document.documentElement.lang=lang;
 document.documentElement.dir=RTL.has(lang)?"rtl":"ltr";
 remoteCache={};try{remoteCache=JSON.parse(localStorage.getItem(remoteCacheKey())||"{}");}catch(e){}
 remoteQueue.clear();
 document.querySelectorAll(".gosu-lang-select").forEach(sel=>sel.value=lang);
 translateNode(document.body);translateTitle();
 updatePrices();
}
function makeSelector(){
 const wrap=document.createElement("span");wrap.className="gosu-lang-wrap";
 wrap.style.cssText="display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap";
 const search=document.createElement("input");search.type="search";search.placeholder="언어 검색";
 search.setAttribute("aria-label","언어 검색");search.style.cssText="width:92px;padding:7px 8px;border:1px solid var(--line,#dde5df);border-radius:999px;background:var(--surface,#fff);color:var(--ink,#1d2621);font:inherit;font-size:13px";
 const sel=document.createElement("select");sel.className="gosu-lang-select";sel.setAttribute("aria-label","언어");
 sel.style.cssText="width:118px;padding:7px 8px;border:1px solid var(--line,#dde5df);border-radius:999px;background:var(--surface,#fff);color:var(--ink,#1d2621);font:inherit;font-size:13px;font-weight:700";
 LANGS.forEach(([code,native,english])=>{
  const o=document.createElement("option");o.value=code;o.textContent=native;o.dataset.search=(native+" "+english+" "+code).toLowerCase();sel.appendChild(o);
 });
 sel.value=lang;
 search.addEventListener("input",()=>{
  const q=search.value.trim().toLowerCase();
  [...sel.options].forEach(o=>o.hidden=!!q&&!o.dataset.search.includes(q));
  const first=[...sel.options].find(o=>!o.hidden);
  if(first&&sel.selectedOptions[0]&&sel.selectedOptions[0].hidden){sel.value=first.value;applyLanguage(first.value);}
 });
 sel.addEventListener("change",()=>applyLanguage(sel.value));
 wrap.append(search,sel);return wrap;
}
function injectSelectors(){
 const settings=document.getElementById("languageSettings");
 if(settings&&!settings.querySelector(".gosu-lang-wrap"))settings.appendChild(makeSelector());
 const nav=document.querySelector(".nav-links,.topnav nav,header nav");
 if(nav&&!nav.querySelector(".gosu-lang-wrap"))nav.appendChild(makeSelector());
}
let priceDisplay=null,clubPriceDisplay=null,annualPriceDisplay=null,annualClubPriceDisplay=null,annualTotalDisplay=null,annualClubTotalDisplay=null;
async function updatePrices(){
 if(!priceDisplay){
  try{
   const r=await fetch("https://chesslab.khskhs1217.workers.dev/api/auth/premium");
   const d=await r.json(),pricing=d.plan&&d.plan.pricing;
   priceDisplay=pricing&&pricing.display;
   clubPriceDisplay=pricing&&pricing.club&&pricing.club.display;
   annualPriceDisplay=pricing&&pricing.annual&&pricing.annual.display;
   annualClubPriceDisplay=pricing&&pricing.annual&&pricing.annual.club&&pricing.annual.club.display;
   annualTotalDisplay=pricing&&pricing.annual&&pricing.annual.totalDisplay;
   annualClubTotalDisplay=pricing&&pricing.annual&&pricing.annual.club&&pricing.annual.club.totalDisplay;
  }catch(e){}
 }
 if(priceDisplay)document.querySelectorAll(".premium-price-value").forEach(el=>el.textContent=priceDisplay);
 if(clubPriceDisplay)document.querySelectorAll(".premium-club-price-value").forEach(el=>el.textContent=clubPriceDisplay);
 if(annualPriceDisplay)document.querySelectorAll(".premium-annual-price-value").forEach(el=>el.textContent=annualPriceDisplay);
 if(annualClubPriceDisplay)document.querySelectorAll(".premium-annual-club-price-value").forEach(el=>el.textContent=annualClubPriceDisplay);
 if(annualTotalDisplay)document.querySelectorAll(".premium-annual-total-value").forEach(el=>el.textContent=annualTotalDisplay);
 if(annualClubTotalDisplay)document.querySelectorAll(".premium-annual-club-total-value").forEach(el=>el.textContent=annualClubTotalDisplay);
}
const style=document.createElement("style");
style.textContent=".board,.pzBoard,.sq,.coord{direction:ltr!important}html[dir=rtl] .nav-links,html[dir=rtl] .topnav nav{margin-left:0;margin-right:auto}";
document.head.appendChild(style);
injectSelectors();
applyLanguage(lang);
let timer=null;
new MutationObserver(mutations=>{
 clearTimeout(timer);
 timer=setTimeout(()=>{injectSelectors();translateNode(document.body);translateTitle();updatePrices();},80);
}).observe(document.body,{childList:true,subtree:true,characterData:true});
const nativeAlert=window.alert.bind(window),nativeConfirm=window.confirm.bind(window),nativePrompt=window.prompt.bind(window);
window.alert=msg=>nativeAlert(translateText(String(msg)));
window.confirm=msg=>nativeConfirm(translateText(String(msg)));
window.prompt=(msg,def)=>nativePrompt(translateText(String(msg)),def);
window.GOSU_I18N={languages:LANGS.map(x=>x[0]),setLanguage:applyLanguage};
})();
