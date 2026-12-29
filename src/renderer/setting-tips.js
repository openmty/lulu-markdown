// Values follow the locale order in shared/i18n.js. Separate topics disambiguate repeated labels.
export const settingTips = {
  "为历史对话建立检索索引": ["仅建索引时不会用 AI 提取偏好。可单独选择整理。","僅建索引時不會用 AI 提取偏好。可單獨選擇整理。","Index chats without AI extraction. Select review separately.","索引のみの場合は AI による抽出を行いません。","색인만 만들면 AI 추출은 실행되지 않습니다."],
  "使用 AI 整理历史对话": ["仅使用授权的整理模型分析所选用户消息，可能产生费用。","僅使用授權的整理模型分析選取的訊息，可能產生費用。","Analyze selected user messages with the approved model. Fees may apply.","選択した発言を許可済みモデルで分析します。料金がかかる場合があります。","승인된 모델로 선택한 메시지를 분석합니다. 요금이 발생할 수 있습니다."],
  "有效期": ["选择截止日期，到期后不再引用。留空表示长期保留。","選擇截止日期，到期後不再引用。留空表示長期保留。","Set the last date to use this memory. Leave blank for no expiry.","参照の最終日を選びます。空欄の場合は無期限です。","마지막 참조일을 선택합니다. 비워 두면 만료되지 않습니다."],
  "专用模型重排": ["候选较多时用已授权模型优化顺序。重视速度时可关闭。","候選較多時用授權模型最佳化排序。重視速度時可關閉。","Rank many matches with an approved model. Disable for speed.","候補が多いときに許可済みのモデルで並べ替えます。速度優先ならオフにします。","후보가 많을 때 승인된 모델로 정렬합니다. 속도가 중요할 때는 끕니다."],
  "存储与索引": ["查看文本及向量的估算大小。切换模型后可清理旧向量。","檢視文字和向量大小估算。切換模型後可清理舊向量。","Review estimated text and vector sizes. Remove stale vectors after switching models.","テキストとベクトルの推定容量を確認します。モデル変更後に古いベクトルを削除できます。","텍스트 및 벡터 예상 크기를 확인합니다. 모델 변경 후 오래된 벡터를 삭제할 수 있습니다."],
  "AI 记忆": ["管理偏好、历史及模型权限。","管理偏好、歷史與模型權限。","Manage preferences, history and permissions.","好みや履歴、権限を管理します。","선호, 기록 및 권한을 관리합니다."],
  "记忆模式": ["默认自动。可选择逐条确认或仅手动添加。","預設自動。可逐條確認或手動新增。","Automatic by default. Review suggestions or save manually.","初期値は自動です。提案の確認や手動保存も可能です。","기본은 자동입니다. 제안을 검토하거나 직접 저장하세요."],
  "自动记住有价值的信息": ["识别偏好和决策。关闭后仍可手动添加。","識別偏好與決策。關閉後仍可手動新增。","Identify preferences and decisions. Turn off to save manually.","好みや決定を検出します。オフなら手動保存です。","선호와 결정을 인식합니다. 끄면 직접 저장합니다."],
  "参考历史对话": ["查找已授权的旧问答。关闭后只用长期记忆。","搜尋已授權的舊問答。關閉後只用長期記憶。","Find approved chats. Turn off to use only saved memories.","許可済みの履歴を検索します。オフなら保存した記憶のみ使います。","허용된 대화를 검색합니다. 끄면 저장된 기억만 사용합니다."],
  "设为重要记忆": ["优先引用，自动整理不会覆盖。","優先引用，自動整理不覆蓋。","Prioritize this rule and prevent automatic changes.","優先して参照し、自動変更から保護します。","우선 참조하며 자동 변경을 막습니다."],
  "解除旧范围与模型限制": ["跨对话共享旧记忆时勾选。","跨對話共用舊記憶時勾選。","Share a legacy entry across approved chats.","許可済みチャットで共有する場合に選びます。","이전 기억을 승인된 대화에서 공유할 때 선택하세요."],
  "记忆展示方式": ["更改通知，不影响保存规则。","變更通知，不影響儲存規則。","Change notifications without affecting storage.","通知のみ変更します。","저장 규칙 변경 없이 알림을 조정합니다."],
  "历史对话参考范围": ["限制搜索时段，保留原记录。","限制搜尋期間，保留原記錄。","Limit lookback without deleting chats.","履歴を削除せず検索期間を制限します。","기록을 삭제하지 않고 기간을 제한합니다."],
  "自定义天数": ["0 表示全部已授权历史。","0 表示所有已授權歷史。","Zero includes all approved history.","0 は許可した全履歴です。","0은 승인된 전체 기록입니다."],
  "记忆整理模型": ["选择授权模型提取记忆和分析文风。","選擇授權模型提取記憶和分析文風。","Choose a model for extraction and style analysis.","抽出と文体分析のモデルを選びます。","추출과 문체 분석용 모델을 선택합니다."],
  "记忆检索策略": ["向量不可用时自动使用关键词。","向量不可用時自動使用關鍵字。","Fall back to keywords if vectors are unavailable.","ベクトルが使えない場合はキーワードを使います。","벡터 사용 불가 시 키워드를 사용합니다."],
  "记忆上下文预算": ["自动分配或指定 Token 上限。","自動分配或指定 Token 上限。","Allocate automatically or set a token cap.","自動配分かトークン上限を選びます。","자동 할당하거나 토큰 한도를 지정합니다."],
  "记忆占比上限 (%)": ["限制记忆比例，为正文留出空间。","限制記憶比例，保留正文空間。","Cap memory usage to leave space for text.","本文のために記憶の割合を制限します。","본문 공간을 위해 기억 비율을 제한합니다."],
  "模型服务授权": ["按用途授权。后台整理及远程检索需预先允许。","依用途授權。背景整理及遠端檢索須先允許。","Approve each use separately. Background review and remote search require prior approval.","用途ごとに許可します。自動整理と外部検索には事前許可が必要です。","용도별로 승인합니다. 자동 정리와 원격 검색은 사전 허용이 필요합니다."],
  "隐私隔离工作区": ["阻止其他工作区读取本项目记录。","防止其他工作區讀取本專案記錄。","Keep project records out of other workspaces.","他の領域からの参照を防ぎます。","다른 공간의 참조를 막습니다."],
  "隔离区使用通用写作偏好": ["允许通用偏好，不共享外部历史。","允許通用偏好，不共用外部歷史。","Allow general preferences without outside chats.","共通の好みのみ許可し、外部履歴は共有しません。","공통 선호만 허용하고 외부 대화는 공유하지 않습니다."],
  "AI 对话与记忆": ["合并历史、风格和附件。临时对话除外，换机后重新授权。","合併歷史、文風及附件。臨時對話除外，換機後重新授權。","Merge chats, styles and attachments. Temporary chats are excluded. Reauthorize after migration.","履歴、文体、添付を統合します。一時チャットは除外し移行後に再許可します。","기록, 문체와 첨부를 병합합니다. 임시 대화는 제외하며 이전 후 재승인합니다."],
  "记忆向量": ["包含记忆索引以加快恢复。","包含記憶索引以加快復原。","Include memory vectors for faster recovery.","記憶ベクトルを含めて復元を高速化します。","빠른 복원을 위해 기억 벡터를 포함합니다."],
  "历史对话向量": ["历史索引较大，可在新设备重建。","歷史索引較大，可在新裝置重建。","Large chat vectors can be rebuilt after migration.","大きな履歴索引は新端末で再構築できます。","큰 대화 색인은 새 기기에서 재구축할 수 있습니다."],
  "问答模式": ["日常问题用知识问答，只发送匹配片段。要汇总全库时选择深度分析，确认后会分批发送全部已索引文档。","日常問題用知識問答，只傳送相符片段。要彙整全庫時選擇深度分析，確認後會分批傳送所有已索引文件。","For everyday questions, send matching passages. To review an entire collection, choose deep analysis and confirm sending all indexed documents in batches.","通常の質問では関連箇所を送信します。全体をまとめるときは詳細分析を選び、確認後に索引済み文書を分割送信します。","일반 질문에는 관련 구절만 보냅니다. 전체 내용을 종합하려면 심층 분석을 선택하세요. 확인 후 색인된 모든 문서를 나누어 보냅니다."],
  "重排方式": ["候选片段较多时，用专用模型重新排序。选择大模型重排会把问题和候选片段额外发送给聊天模型。优先速度时关闭重排。","候選片段較多時，用專用模型重新排序。大型語言模型重排會將問題和候選片段額外傳送給聊天模型。速度優先時請關閉。","Use a dedicated reranker to sort many candidates. Chat reranking sends your question and candidate passages to the chat model in an extra call. Turn it off for speed.","候補が多い場合は専用モデルで並べ替えます。チャットモデルを選ぶと質問と候補を追加送信します。速度を優先する場合はオフにします。","후보가 많을 때 전용 모델로 정렬하세요. 채팅 모델을 선택하면 질문과 후보 구절을 추가 전송합니다. 속도가 중요하면 끄세요."],
  "AI 查询扩展": ["用词与原文不同时可开启。聊天模型会收到问题，生成相关词并与原问题一起检索。","用詞與原文不同時可開啟。聊天模型會收到問題，產生相關詞並與原問題一起檢索。","If your wording differs from the source, send the question to the chat model to generate related terms for the same search.","原文と表現が異なる場合、チャットモデルに質問を送り、関連語を追加して検索します。","원문과 표현이 다를 때 질문을 채팅 모델에 보내 관련 검색어를 받아 함께 검색합니다."],
  "检索应用范围": ["默认仅本次提问，回答成功后恢复原设置。连续追问可选当前会话。重置后点击完成，恢复全局检索设置。","預設僅本次提問，回答成功後恢復原設定。連續追問可選目前對話。重設後按完成可恢復全域檢索設定。","Changes apply to one question by default and reset after a successful answer. Choose this chat for follow-ups. Select Reset and Done to use global defaults.","既定では回答が成功すると元の設定に戻ります。続けて質問する場合は現在の会話を選びます。リセットして完了すると全体の設定に戻ります。","기본값은 이번 질문만 적용하며 응답 성공 후 복원됩니다. 계속 질문하려면 현재 대화를 선택하세요. 초기화 후 완료를 누르면 전체 설정을 사용합니다."],
  "本地模型": ["导入可信 ZIP 或目录后选择模型。也可把含 manifest.json 的目录放在模型目录下再扫描。","匯入可信 ZIP 或目錄後選擇模型。也可將含 manifest.json 的目錄放在模型目錄下再掃描。","Import a trusted ZIP or folder, then select the model. You can also place a folder containing manifest.json in the model folder and rescan.","信頼できる ZIP またはフォルダーを読み込み、モデルを選びます。manifest.json を含むフォルダーを配置して再スキャンもできます。","신뢰할 수 있는 ZIP이나 폴더를 가져와 모델을 선택하세요. manifest.json이 든 폴더를 넣고 다시 검색해도 됩니다."],
  "模型目录": ["导入可信 ZIP 或目录后选择模型。也可把含 manifest.json 的目录放在模型目录下再扫描。","匯入可信 ZIP 或目錄後選擇模型。也可將含 manifest.json 的目錄放在模型目錄下再掃描。","Import a trusted ZIP or folder, then select the model. You can also place a folder containing manifest.json in the model folder and rescan.","信頼できる ZIP またはフォルダーを読み込み、モデルを選びます。manifest.json を含むフォルダーを配置して再スキャンもできます。","신뢰할 수 있는 ZIP이나 폴더를 가져와 모델을 선택하세요. manifest.json이 든 폴더를 넣고 다시 검색해도 됩니다."],
  "向量模型": ["混合检索兼顾专有名词和相似表达。未启用向量模型时仍可用关键词。","混合檢索兼顧專有名詞和相似表達。未啟用向量模型時仍可用關鍵字。","Hybrid retrieval combines exact terms and similar meanings. Keywords work without an embedding model.","ハイブリッド検索は固有名詞と意味の近い表現を探します。モデルがなくてもキーワードを使えます。","하이브리드 검색은 고유 명사와 유사한 표현을 함께 찾습니다. 모델 없이도 키워드 검색이 가능합니다."],
  "检索方式": ["混合检索兼顾专有名词和相似表达。未启用向量模型时仍可用关键词。","混合檢索兼顧專有名詞和相似表達。未啟用向量模型時仍可用關鍵字。","Hybrid retrieval combines exact terms and similar meanings. Keywords work without an embedding model.","ハイブリッド検索は固有名詞と意味の近い表現を探します。モデルがなくてもキーワードを使えます。","하이브리드 검색은 고유 명사와 유사한 표현을 함께 찾습니다. 모델 없이도 키워드 검색이 가능합니다."],
  "知识库": ["混合检索兼顾专有名词和相似表达。未启用向量模型时仍可用关键词。","混合檢索兼顧專有名詞和相似表達。未啟用向量模型時仍可用關鍵字。","Hybrid retrieval combines exact terms and similar meanings. Keywords work without an embedding model.","ハイブリッド検索は固有名詞と意味の近い表現を探します。モデルがなくてもキーワードを使えます。","하이브리드 검색은 고유 명사와 유사한 표현을 함께 찾습니다. 모델 없이도 키워드 검색이 가능합니다."],
  "重排序": ["用专用模型对候选片段重新排序，提高相关性，但会增加耗时。没有候选时不会调用模型。","用專用模型重新排序候選片段，可提高相關性，但會增加耗時。沒有候選時不會呼叫模型。","A dedicated reranker can improve relevance at the cost of additional latency. It runs only if there are candidates.","専用モデルは候補の関連性を再評価します。時間がかかるため候補があるときだけ実行します。","전용 모델로 관련성을 다시 평가합니다. 시간이 더 걸리므로 후보가 있을 때만 실행합니다."],
  "重排序模型": ["选择专用重排模型后，可在「设置 → 知识库」开启默认重排，也可在搜索或提问时临时开启。","選擇專用重排模型後，可在「設定 → 知識庫」開啟預設重排，也可在搜尋或提問時暫時開啟。","After choosing a reranker, turn it on by default in Settings → Knowledge base or enable it for a single search or question.","専用モデルを選んだら、設定のナレッジベースで既定にするか、検索や質問ごとに有効にします。","전용 모델 선택 후 설정의 지식 베이스에서 기본으로 켜거나 검색 또는 질문마다 켤 수 있습니다."],
  "接口": ["填写完整接口地址并测试。只有选择服务后才会发送查询或索引片段，迁移后需重新授权。","填寫完整介面位址並測試。選用服務後才會傳送查詢或索引片段，遷移後需重新授權。","Test the full endpoint URL. Selecting the service allows sending queries or passages. Reauthorize after migration.","完全な URL をテストします。選択すると質問や文書の一部を送ります。移行後は再承認が必要です。","전체 URL을 테스트하세요. 서비스 선택 시 질문 또는 문서 일부가 전송됩니다. 이전 후 다시 승인하세요."],
  "兼容服务": ["填写完整接口地址并测试。只有选择服务后才会发送查询或索引片段，迁移后需重新授权。","填寫完整介面位址並測試。選用服務後才會傳送查詢或索引片段，遷移後需重新授權。","Test the full endpoint URL. Selecting the service allows sending queries or passages. Reauthorize after migration.","完全な URL をテストします。選択すると質問や文書の一部を送ります。移行後は再承認が必要です。","전체 URL을 테스트하세요. 서비스 선택 시 질문 또는 문서 일부가 전송됩니다. 이전 후 다시 승인하세요."],
  "性能模式": ["自动模式根据内存和线程数选取负载。编辑卡顿时选轻量。","自動模式依記憶體和執行緒數選取負載。編輯卡頓時選輕量。","Auto adjusts to RAM and CPU threads. Choose Light if typing feels slow.","自動はメモリと CPU に合わせます。入力が遅い場合は軽量を選択してください。","자동은 메모리와 CPU에 맞춥니다. 입력이 느리면 경량을 선택하세요."],
  "向量索引目录": ["可按库指定模型。切换模型或存储目录后在后台生成索引，保留原目录。","可依知識庫指定模型。切換模型或儲存目錄後在背景產生索引，保留原目錄。","Set a model per library. Changing the model or folder starts background indexing and retains the old folder.","ライブラリ別に指定できます。変更時は元のフォルダーを残してバックグラウンドで索引を作ります。","라이브러리마다 모델을 선택하세요. 변경 시 기존 폴더를 유지하고 백그라운드에서 색인을 만듭니다."],
  "索引状态": ["可按库指定模型。切换模型或存储目录后在后台生成索引，保留原目录。","可依知識庫指定模型。切換模型或儲存目錄後在背景產生索引，保留原目錄。","Set a model per library. Changing the model or folder starts background indexing and retains the old folder.","ライブラリ別に指定できます。変更時は元のフォルダーを残してバックグラウンドで索引を作ります。","라이브러리마다 모델을 선택하세요. 변경 시 기존 폴더를 유지하고 백그라운드에서 색인을 만듭니다."],
  "证据不足时": ["严格模式停止提问，智能提示先询问，宽松模式继续并提醒核实。","嚴格模式停止提問，智慧提示先詢問，寬鬆模式繼續並提醒核實。","Strict stops the request. Ask first requests confirmation. Lenient continues with a warning.","厳格では停止し、確認では続行を尋ね、柔軟では警告付きで続行します。","엄격은 요청을 중단하고 먼저 묻기는 확인을 요청하며 유연은 경고와 함께 계속합니다."],
  "包含向量索引": ["向量仅在内容和模型匹配时复用。离线迁移可选附带官方模型，备份会变大。","向量只在內容和模型相符時重用。離線遷移可選擇包含官方模型，備份會變大。","Vectors are reused only for matching content and models. Include catalog models for offline migration at the cost of a larger backup.","内容とモデルが一致するベクトルのみ再利用します。オフライン移行用にモデルを含めると容量が増えます。","내용과 모델이 일치할 때만 벡터를 재사용합니다. 오프라인 이전 시 모델을 포함하면 백업이 커집니다."],
  "包含已安装的官方模型": ["向量仅在内容和模型匹配时复用。离线迁移可选附带官方模型，备份会变大。","向量只在內容和模型相符時重用。離線遷移可選擇包含官方模型，備份會變大。","Vectors are reused only for matching content and models. Include catalog models for offline migration at the cost of a larger backup.","内容とモデルが一致するベクトルのみ再利用します。オフライン移行用にモデルを含めると容量が増えます。","내용과 모델이 일치할 때만 벡터를 재사용합니다. 오프라인 이전 시 모델을 포함하면 백업이 커집니다."],
  "语言与外观": [
    "选择界面语言和配色，立即预览效果。换到夜间写作时，可在这里改用深色皮肤。",
    "選擇介面語言與配色，立即預覽效果。夜間寫作時可在這裡改用深色主題。",
    "Pick a language and preview a theme instantly. Try a dark theme for evening writing.",
    "表示言語や配色を選ぶとすぐに反映されます。夜間の執筆にはダークテーマが便利です。",
    "언어와 테마를 선택하면 바로 적용됩니다. 야간 작업에는 어두운 테마를 사용해 보세요."
  ],
  "界面语言": [
    "从下拉列表选择语言，菜单和使用手册会立即切换。对照外语教程时可随时切换，文档原文保持不变。",
    "從下拉選單選擇語言，選單與使用手冊會立即切換。對照外語教學時可隨時切換，文件原文維持不變。",
    "Choose a language for menus and the manual. Switch while following a tutorial without changing your document.",
    "一覧から言語を選ぶとメニューとガイドが切り替わります。外国語の解説を読むときも本文は変わりません。",
    "목록에서 메뉴와 설명서의 언어를 선택하세요. 외국어 강의를 따라 할 때도 문서 원문은 그대로 유지됩니다."
  ],
  "皮肤": [
    "点击色卡切换编辑器和图表的配色。长时间阅读可试试护眼皮肤，夜间可选深色皮肤。",
    "點選色卡切換編輯器和圖表的配色。長時間閱讀可試試護眼主題，夜間可選深色主題。",
    "Select a swatch to recolor the editor and diagrams. Try a softer palette for long reading sessions.",
    "色見本を選ぶとエディターと図の配色が変わります。長時間の読書には落ち着いた色がおすすめです。",
    "색상 카드를 선택하면 편집기와 다이어그램 색상이 바뀝니다. 오래 읽을 때는 눈이 편한 색상을 사용해 보세요."
  ],
  "AI 助手": [
    "先在「模型服务」配置并测试连接，再保存。需要连续审阅长文时，在「上下文」中调整轮数与窗口。",
    "先在「模型服務」設定並測試連線，再儲存。需連續審閱長文時，在「上下文」中調整輪數與視窗。",
    "Configure and test a model, then save. For longer reviews, adjust the turn count and context window under Context.",
    "モデルを設定して接続テスト後に保存します。長文のレビューにはコンテキストの往復数とサイズを調整します。",
    "모델을 설정하고 연결을 테스트한 뒤 저장하세요. 긴 문서를 검토할 때는 컨텍스트에서 대화 횟수와 창 크기를 조절하세요."
  ],
  "网络与隐私": [
    "选择允许访问的网络范围，保存后对新请求生效。公司私有服务可选内网，再填写允许的地址。",
    "選擇允許存取的網路範圍，儲存後對新請求生效。公司私有服務可選內網，再填寫允許的位址。",
    "Choose where new requests can go, then save. For a company server, select intranet and list the allowed addresses.",
    "接続範囲を選んで保存すると新しいリクエストに適用されます。社内用ならイントラネットを選び、接続先を登録します。",
    "네트워크 범위를 선택하고 저장하면 새 요청에 적용됩니다. 사내 서버는 내부망을 선택하고 허용할 주소를 입력하세요."
  ],
  "历史版本": [
    "所有 Markdown 文件首次编辑时自动保留原文。可调整保存间隔、保留期限和空间上限。历史仅存本机，未加密。",
    "所有 Markdown 檔案首次編輯時自動保留原文。可調整儲存間隔、保留期限和空間上限。歷史僅存本機，未加密。",
    "The first edit keeps the original for every Markdown file. Adjust timing, retention and storage limits here. Local history is unencrypted.",
    "すべての Markdown ファイルの初回編集時に原文を保持します。記録間隔、保存期間、容量上限を調整できます。端末内の履歴は暗号化されません。",
    "모든 Markdown 파일을 처음 편집할 때 원문을 보관합니다. 저장 간격, 보관 기간 및 저장 한도를 설정하세요. 로컬 기록은 암호화되지 않습니다."
  ],
  "备份": [
    "选择数据类别并导出加密备份。换电脑时在新设备上点同一类别的导入按钮，选择备份并输入原密码。",
    "選擇資料類別並匯出加密備份。換電腦時在新裝置點選同一類別的匯入按鈕，選取備份並輸入原密碼。",
    "Export an encrypted backup by category. On a new computer, import the same category and enter the original backup password.",
    "種類を選んで暗号化したバックアップを書き出します。新しい端末では同じ種類を選んで元のパスワードで読み込みます。",
    "종류를 선택해 암호화된 백업을 내보내세요. 새 기기에서 같은 종류를 가져올 때 기존 백업 암호를 입력하세요."
  ],
  "使用手册": [
    "按 F1 可随时打开手册。初次使用时可查看编辑、导出和 AI 助手的操作步骤。",
    "按 F1 可隨時開啟手冊。初次使用時可查看編輯、匯出與 AI 助手的操作步驟。",
    "Press F1 to open the guide at any time. Start here for steps on editing, exporting and using AI.",
    "F1 でいつでもガイドを開けます。初めて編集や書き出し、AI を使うときに手順を確認できます。",
    "F1을 누르면 언제든지 설명서가 열립니다. 편집, 내보내기, AI 기능을 처음 사용할 때 참고하세요."
  ],
  "关于": [
    "在这里查看当前安装的 Lulu MD 版本。反馈问题时附上版本号，方便复现。",
    "在此查看目前安裝的 Lulu MD 版本。回報問題時附上版本號，方便重現。",
    "Check the installed Lulu MD version here. Include it in a bug report to help others reproduce the issue.",
    "インストール済みの Lulu MD のバージョンを確認できます。不具合の報告時にお知らせください。",
    "현재 설치한 Lulu MD 버전을 확인하세요. 문제를 제보할 때 버전을 알려 주시면 재현에 도움이 됩니다."
  ],
  "启用 AI 助手": [
    "勾选后配置模型，测试连接并保存，即可用 AI 润色或审阅。发送前核对所选服务和文档范围。",
    "勾選後設定模型，測試連線並儲存，即可用 AI 潤稿或審閱。送出前請核對服務和文件範圍。",
    "Enable, configure a model, test and save to start reviewing text. Check the service and document scope before sending.",
    "有効にしてモデルを設定し、接続テスト後に保存すると文章を校正できます。送信前にサービスと対象範囲を確認してください。",
    "활성화 후 모델을 설정하고 연결 테스트를 거쳐 저장하면 글을 다듬을 수 있습니다. 전송 전 서비스와 문서 범위를 확인하세요."
  ],
  "在本机加密保存完整对话": [
    "下次还要接着聊时勾选，完整问答会加密保存在本机。关闭后已有记录仍保留，临时对话不保存。",
    "下次還要接著聊時勾選，完整問答會加密儲存在本機。關閉後已有記錄仍保留，臨時對話不儲存。",
    "Enable to resume chats later with an encrypted local copy. Turning it off keeps existing records. Temporary chats are excluded.",
    "後で再開するには有効にして会話を端末に暗号化保存します。無効にしても既存の履歴は残り、一時チャットは保存されません。",
    "나중에 이어서 대화하려면 켜세요. 기기에 암호화해 저장하며 꺼도 기존 기록은 남습니다. 임시 대화는 저장하지 않습니다."
  ],
  "默认模型": [
    "下拉选择常用模型并保存。要在本地模型和云端服务间切换，可用「新增」分别配置。",
    "下拉選擇常用模型並儲存。要在本機模型和雲端服務間切換，可用「新增」分別設定。",
    "Select your usual model and save. Add separate profiles to switch between local and hosted services.",
    "よく使うモデルを選び保存します。ローカルとクラウドを切り替える場合は設定を個別に追加します。",
    "자주 쓰는 모델을 선택하고 저장하세요. 로컬 모델과 클라우드 서비스를 번갈아 쓰려면 각각 추가하세요."
  ],
  "接口类型": [
    "按服务提供的协议选择。直连 Ollama 可选 Ollama，使用兼容网关选 OpenAI 兼容。切换后重新核对地址、模型和密钥。",
    "依服務提供的協定選擇。直連 Ollama 可選 Ollama，使用相容閘道選 OpenAI 相容。切換後重新核對位址、模型和金鑰。",
    "Match the server protocol. Choose Ollama for its native API or OpenAI compatible for a compatible gateway. Recheck the URL, model and key after switching.",
    "サーバーの仕様に合わせて Ollama または OpenAI 互換を選びます。変更後は URL、モデル名、キーを再確認してください。",
    "서버 규격에 따라 Ollama 기본 API 또는 OpenAI 호환을 선택하세요. 전환 후 주소, 모델, 키를 다시 확인하세요."
  ],
  "服务地址": [
    "填写服务的基础地址。Ollama 示例为 http://localhost:11434，兼容接口可填 http://127.0.0.1:1234/v1，省略具体聊天路径。",
    "填寫服務的基礎位址。Ollama 範例為 http://localhost:11434，相容介面可填 http://127.0.0.1:1234/v1，省略聊天路徑。",
    "Use the base URL, such as http://localhost:11434 for Ollama or http://127.0.0.1:1234/v1 for a compatible server. Omit the chat route.",
    "ベース URL を入力します。Ollama は http://localhost:11434、互換 API は http://127.0.0.1:1234/v1 などです。チャットのパスは省きます。",
    "기본 주소를 입력하세요. Ollama는 http://localhost:11434, 호환 서비스는 http://127.0.0.1:1234/v1 등이 예입니다. 채팅 경로는 생략하세요."
  ],
  "API Key": [
    "服务需要认证时粘贴提供方签发的密钥。无需认证的本地服务可留空。已保存的密钥需点击「移除密钥」并保存才会删除。",
    "服務需驗證時貼上提供者核發的金鑰。無需驗證的本機服務可留空。刪除舊金鑰請點「移除金鑰」並儲存。",
    "Paste the key issued by your provider. Leave it blank for a local server without authentication. To delete a stored key, choose Remove key and save.",
    "認証が必要な場合は発行されたキーを貼り付けます。認証不要なら空欄で構いません。保存済みのキーは削除を選んで保存します。",
    "인증이 필요하면 서비스에서 발급한 키를 붙여 넣으세요. 인증이 필요 없는 로컬 서버는 비워 두세요. 저장된 키는 삭제 후 저장하세요."
  ],
  "模型名称": [
    "点击「获取模型」后选择，或填写服务端的完整模型 ID。服务不支持列出模型时，手动填写后点「测试连接」。",
    "點「取得模型」後選擇，或填入伺服器的完整模型 ID。服務不提供清單時，手動填寫後點「測試連線」。",
    "Fetch the model list and select a model. If listing is unavailable, enter the exact model ID and test the connection.",
    "一覧を取得してモデルを選びます。一覧に対応していない場合は正確なモデル ID を入力し接続をテストします。",
    "모델 목록을 가져와 선택하세요. 목록을 지원하지 않으면 정확한 모델 ID를 입력하고 연결을 테스트하세요."
  ],
  "首次响应超时（秒）": [
    "等待第一段思考或正文的最长时间，默认 600 秒。大模型冷启动或首次处理长文时，可适当调大。",
    "等待第一段思考或正文的最長時間，預設 600 秒。大型模型冷啟動或初次處理長文時可調高。",
    "Wait up to 600 seconds by default for the first reasoning or answer text. Increase this for cold starts or long documents.",
    "最初の思考または回答が届くまで待つ時間です。既定は 600 秒です。モデルの起動時や長文処理で延ばせます。",
    "첫 추론 또는 답변을 기다리는 시간입니다. 기본값은 600초이며 모델을 처음 로드하거나 긴 글을 처리할 때 늘려 보세요."
  ],
  "输出中断超时（秒）": [
    "限制两次输出间的等待时间，默认 180 秒。每收到思考或正文都会重新计时。回复经常停顿时可调大。",
    "限制兩次輸出間的等待時間，預設 180 秒。每收到思考或正文就重新計時。回覆經常停頓時可調高。",
    "Allow 180 seconds between chunks by default. Each reasoning or answer chunk resets the timer. Increase this if replies pause midstream.",
    "出力の間隔の上限です。思考や回答が届くたびに計時を再開します。途中で止まりやすい場合は既定の 180 秒より長くします。",
    "출력 사이의 대기 시간으로 기본값은 180초입니다. 추론이나 답변이 도착할 때마다 초기화됩니다. 자주 멈춘다면 늘려 보세요."
  ],
  "为此模型开启自动补全": [
    "想在停笔时获得续写建议可勾选。会自动发送光标前 1200 字和后 200 字，可能计费。敏感文档建议关闭。",
    "想在停筆時取得續寫建議可勾選。會自動傳送游標前 1200 字和後 200 字，可能計費。敏感文件建議關閉。",
    "Enable suggestions when you pause. This sends up to 1,200 characters before and 200 after the cursor and may cost extra. Disable for sensitive text.",
    "入力を止めたときに続きを提案します。カーソルの前 1200 文字と後ろ 200 文字が自動送信され、料金が発生する場合があります。機密文書では無効にしてください。",
    "입력을 멈출 때 이어 쓰기를 제안합니다. 커서 앞 1200자와 뒤 200자를 자동 전송하며 요금이 발생할 수 있습니다. 민감한 문서에서는 끄세요."
  ],
  "输入单价": [
    "按服务商报价填写每百万输入 Token 的美元价格。两项单价都填好后，可估算长文审阅的费用。",
    "依服務商報價填入每百萬輸入 Token 的美元價格。兩項單價都填好後，可估算長文審閱的費用。",
    "Enter USD per million input tokens from your provider. Fill both rates to estimate the cost of reviewing long documents.",
    "入力 100 万トークンあたりの米ドル単価を入力します。両方の単価を設定すると長文レビューの費用を見積もれます。",
    "입력 토큰 100만 개당 달러 가격을 입력하세요. 두 단가를 모두 입력하면 긴 문서의 검토 비용을 추정할 수 있습니다."
  ],
  "输出单价": [
    "填写每百万输出 Token 的美元价格，用于估算长回复的费用。与输入单价分开填写，实际费用以服务商账单为准。",
    "填入每百萬輸出 Token 的美元價格，估算長回覆的費用。與輸入單價分開填寫，實際費用依服務商帳單為準。",
    "Enter USD per million output tokens separately to estimate the cost of long answers. Check your provider’s bill for actual charges.",
    "長い回答の費用を見積もるには、出力 100 万トークンあたりの米ドル単価を入力します。実際の料金は請求書で確認してください。",
    "긴 답변의 비용을 추정하려면 출력 토큰 100만 개당 달러 가격을 입력하세요. 실제 비용은 서비스 청구서를 확인하세요."
  ],
  "自定义指令": [
    "把反复使用的写作要求存成快捷指令。点击「新增」，填写名称和指令并保存，以后可在助手里直接选用。",
    "將常用寫作要求存成快捷指令。點「新增」，填入名稱和指令並儲存，之後可在助手裡直接選用。",
    "Save recurring writing tasks as shortcuts. Add a name and instructions, save, then select the action in the assistant.",
    "繰り返す作業を登録できます。追加して名前と指示を入力し、保存するとアシスタントで選べます。",
    "반복하는 작업을 명령으로 저장하세요. 이름과 지시문을 추가해 저장하면 도우미에서 선택할 수 있습니다."
  ],
  "指令名称": [
    "给指令取一个容易辨认的短名称，例如「检查错别字」，方便在助手的操作列表中找到它。",
    "給指令取一個好辨認的短名稱，例如「檢查錯字」，方便在助手的操作清單找到它。",
    "Give the action a short name such as “Check spelling” so you can find it in the assistant.",
    "「誤字チェック」など短く分かりやすい名前を付けると、アシスタントで見つけやすくなります。",
    "도우미에서 쉽게 찾을 수 있도록 ‘맞춤법 검사’처럼 짧은 이름을 입력하세요."
  ],
  "输入指令": [
    "写下任务和输出要求，例如「保留标题，按 {{input}} 的要求改写」。{{input}} 代表本次补充要求，正文由发送范围决定。",
    "寫下任務和輸出要求，例如「保留標題，依 {{input}} 的要求改寫」。{{input}} 代表本次補充要求，正文依傳送範圍決定。",
    "Describe the task, for example “Keep headings and rewrite according to {{input}}”. The placeholder holds extra instructions. The send scope supplies the text.",
    "「見出しを残し {{input}} に沿って修正」などと入力します。{{input}} は追加の要望で、本文は送信範囲で決まります。",
    "‘제목을 유지하고 {{input}}에 따라 수정’처럼 작성하세요. {{input}}에는 추가 요청이 들어가며 본문은 전송 범위로 정합니다."
  ],
  "切换文档": [
    "决定换文件时如何处理对话。并行写多篇文章可选自动跟随文档，跨文件讨论选保持当前会话，想逐次决定可用智能提示。",
    "決定切換檔案時如何處理對話。多篇文章可選自動跟隨文件，跨檔討論選維持目前會話，想逐次決定可用智慧提示。",
    "Follow each document for separate discussions, keep one chat across files or use smart prompts to decide as you switch.",
    "文書ごとに話題を分けるなら自動追従、複数文書を比較するなら会話を維持します。切り替えるたびに確認することもできます。",
    "문서별로 대화하려면 자동 전환을, 여러 파일을 비교하려면 현재 대화 유지를 선택하세요. 매번 안내를 보고 결정할 수도 있습니다."
  ],
  "新对话自动关联": [
    "点击加号默认关联当前文档，便于找回讨论。跨文件写作可选所在工作区，通用问答可选不自动关联。关联不会自动发送正文。",
    "點加號預設關聯目前文件，方便找回討論。跨檔寫作可選所在工作區，通用問答可選不自動關聯。關聯不會自動傳送內文。",
    "New chats link to the active document by default. Choose its workspace for a project or no link for general questions. Linking alone never sends document text.",
    "＋で作る会話は既定で現在の文書に関連付けます。複数の文書を扱うならワークスペース、一般の質問なら関連付けなしを選びます。本文は自動送信されません。",
    "새 대화는 기본적으로 현재 문서에 연결됩니다. 프로젝트 전체는 작업 공간을, 일반 질문은 연결 안 함을 선택하세요. 본문은 자동 전송되지 않습니다."
  ],
  "chat.link": [
    "选择文档或工作区，方便按项目查找对话和匹配记忆。解除关联会保留问答。要让模型阅读正文，请在输入框选择发送范围。",
    "選擇文件或工作區，方便依專案尋找對話並比對記憶。解除關聯會保留問答。要讓模型閱讀內文，請在輸入框選擇傳送範圍。",
    "Link a document or workspace to find this chat and match memories. Unlinking keeps the messages. Choose what to send separately in the composer.",
    "文書やワークスペースを選ぶと会話の検索と記憶の照合に使われます。解除しても会話は残ります。本文の送信範囲は入力欄で選びます。",
    "문서 또는 작업 공간을 연결하면 대화를 찾고 기억을 적용하는 데 쓰입니다. 연결을 해제해도 대화는 남습니다. 보낼 본문은 입력창에서 선택하세요."
  ],
  "发送范围": [
    "仅决定本次附带的材料。润色段落选「附带选中内容」，审阅全文选「附带当前文档」。不附带正文时，仍可能发送历史问答、记忆和手动添加的附件。",
    "只決定本次附加的資料。潤飾段落可附加選取的內容，審閱全文可附加目前文件。未附加內文時仍可能傳送歷史問答、記憶及手動附件。",
    "Include a selection for polishing or the current document for review. Without document text, prior turns, memories and manual attachments may still be sent.",
    "段落の推敲には選択範囲、全文の確認には現在の文書を添付します。本文を付けなくても履歴、記憶、手動の添付ファイルが送信される場合があります。",
    "문단 수정에는 선택 영역을, 전체 검토에는 현재 문서를 첨부하세요. 본문을 첨부하지 않아도 이전 대화, 기억과 직접 추가한 첨부 파일은 전송될 수 있습니다."
  ],
  "会话标题": [
    "选择手动命名、本地规则或 AI 生成。需快速辨认多段对话可用本地规则，AI 命名会调用当前服务，可能计费。",
    "選擇手動命名、本機規則或 AI 產生。想快速辨認對話可用本機規則，AI 命名會呼叫目前服務，可能計費。",
    "Name chats yourself or use local rules for quick titles. AI titles use the current service and may incur charges.",
    "タイトルは手入力か自動生成を選べます。手早く整理するにはローカル規則が便利です。AI 生成には料金がかかる場合があります。",
    "직접 제목을 짓거나 로컬 규칙으로 빠르게 정리하세요. AI 제목은 현재 서비스를 호출하며 요금이 발생할 수 있습니다."
  ],
  "附件": [
    "决定保存对话时如何保留附件。节省空间选仅问答或引用，需要回看当时的附件内容时选快照。",
    "決定儲存對話時如何保留附件。節省空間選僅問答或參照，需要查看當時內容時選快照。",
    "Choose how to store attachments with chats. Save text or references to conserve space, or snapshots to revisit the original content.",
    "添付の保存方法です。容量を節約するには本文のみか参照を、当時の内容を残すにはスナップショットを選びます。",
    "첨부 저장 방식을 선택하세요. 공간을 아끼려면 문답만 또는 참조를, 당시 내용을 보려면 스냅샷을 선택하세요."
  ],
  "保留时间": [
    "按最后更新时间计算普通会话的保留期。开启自动清理后，短期任务可选 7 天，长期查阅可选永久保留。",
    "依最後更新時間計算一般會話的保留期。開啟自動清理後，短期任務可選 7 天，長期查閱可選永久保留。",
    "Set chat retention from the last update. With auto cleanup on, choose 7 days for short tasks or forever for long-term reference.",
    "最終更新からの保持期間です。自動整理を使う場合、短期作業なら 7 日、長く参照するなら無期限を選びます。",
    "마지막 업데이트 이후의 보관 기간입니다. 자동 정리 사용 시 단기 작업은 7일, 장기 보관은 영구를 선택하세요."
  ],
  "回收站保留（天）": [
    "设置已删除对话在回收站停留的天数。自动清理默认按 30 天处理，想留更久以便找回可调大。",
    "設定已刪對話在資源回收筒停留的天數。自動清理預設為 30 天，需要更多時間復原時可調高。",
    "Set how many days deleted chats stay in the trash. Increase the default 30 days for a longer recovery period before auto cleanup.",
    "削除した会話を自動整理するまでの日数です。復元期間を延ばすには既定の 30 日より長くします。",
    "삭제한 대화가 자동 정리될 때까지의 일수입니다. 복구 기간을 늘리려면 기본값 30일보다 크게 설정하세요."
  ],
  "空间上限（MB）": [
    "限制本机对话和记忆的存储量，默认 1024 MB。保存大量附件快照时可提高上限，空间不足时先清理旧对话。",
    "限制本機對話與記憶的儲存量，預設 1024 MB。儲存大量附件快照可提高上限，空間不足時先清理舊對話。",
    "Limit local chats and memories to 1,024 MB by default. Raise it for many attachment snapshots or remove old chats when full.",
    "会話と記憶の保存容量です。既定は 1024 MB です。添付が多ければ上限を増やすか古い会話を整理します。",
    "로컬 대화와 기억의 용량 한도는 기본 1024 MB입니다. 첨부가 많으면 한도를 높이거나 오래된 대화를 정리하세요."
  ],
  "启动时恢复上次会话": [
    "经常跨天继续写作可勾选，启动时回到上次保存的对话。需要同时开启本机对话保存。",
    "常跨日繼續寫作可勾選，啟動時回到上次儲存的對話。需同時開啟本機對話儲存。",
    "Enable with local chat saving to reopen your last saved chat when resuming work the next day.",
    "会話のローカル保存と一緒に有効にすると、翌日の起動時に前回の会話を再開できます。",
    "기기 내 대화 저장과 함께 켜면 다음 날 시작할 때 마지막 저장 대화를 이어 갈 수 있습니다."
  ],
  "允许跨模型继续对话": [
    "想换模型复核同一问题时开启。继续前请确认新服务可以接收相关历史内容，需隔离不同服务时关闭。",
    "想換模型複核同一問題時開啟。繼續前請確認新服務可接收相關歷史，需隔離不同服務時關閉。",
    "Enable to get a second opinion in the same chat. Check that the new service may receive prior messages. Disable to keep services separate.",
    "会話の途中で別のモデルに相談する場合に有効にします。新しいサービスに履歴を送信してよいか確認してください。",
    "같은 대화에서 다른 모델의 의견을 받으려면 켜세요. 새 서비스에 이전 내용을 보내도 되는지 확인하세요."
  ],
  "自动清理": [
    "开启后按保留期移除过期对话和回收站记录。长期资料可先置顶、收藏或归档，避免普通会话到期被清理。",
    "開啟後依保留期移除過期對話和回收筒記錄。長期資料可先置頂、收藏或封存，避免一般會話到期被清理。",
    "Enable to remove expired chats and trash. Pin, favorite or archive active chats you want to keep beyond their retention period.",
    "期限切れの会話とゴミ箱を自動整理します。残したい会話はピン留め、お気に入り、アーカイブで保護できます。",
    "기간이 지난 대화와 휴지통을 정리합니다. 계속 보관할 대화는 고정, 즐겨찾기 또는 보관 처리하세요."
  ],
  "允许后台智能压缩": [
    "使用 AI 智能压缩时可勾选，让旧对话在后台生成摘要，减少发送前的等待。额外调用可能计费。",
    "使用 AI 智慧壓縮時可勾選，讓舊對話在背景產生摘要，減少傳送前的等待。額外呼叫可能計費。",
    "With AI compression, enable background summaries to reduce waiting before sending. Extra requests may cost money.",
    "AI 圧縮時に有効にすると、過去の会話をバックグラウンドで要約して送信前の待ち時間を短縮します。追加料金がかかる場合があります。",
    "AI 압축 시 백그라운드에서 이전 대화를 요약해 전송 전 대기를 줄입니다. 추가 요금이 발생할 수 있습니다."
  ],
  "保存服务返回的思考内容": [
    "需要事后查看模型公开返回的思考文本时，配合对话保存开启。只需保留问答或想节省空间时关闭。",
    "需要日後查看模型公開回傳的思考文字時，搭配對話儲存開啟。只想保留問答或節省空間時關閉。",
    "Enable with chat saving to revisit reasoning text supplied by the service. Leave off to keep just the exchange and save space.",
    "サービスから返された思考テキストを後で読む場合は会話保存と併用します。容量を節約するにはオフにします。",
    "서비스가 반환한 추론 텍스트를 나중에 보려면 대화 저장과 함께 켜세요. 공간을 절약하려면 끄세요."
  ],
  "模型独立配置": [
    "勾选后为当前模型单独设置上下文参数，其他模型仍用各自的设置。大小模型混用时，可分别填写实际窗口。",
    "勾選後可為目前模型單獨設定上下文參數。混用大小模型時，可分別填寫實際視窗。",
    "Override context settings for the selected model. Use separate window sizes when switching between small and large models.",
    "選択したモデル専用の設定を使います。大小のモデルを併用するときは、それぞれに合うサイズを指定します。",
    "선택한 모델의 컨텍스트를 따로 설정합니다. 크기가 다른 모델을 함께 쓸 때 창 크기를 각각 입력하세요."
  ],
  "上下文轮数": [
    "一问一答算一轮，默认最多带上最近 6 轮。连续修改可调大，设为 0 会跳过历史问答和摘要，记忆另行控制。",
    "一問一答算一輪，預設最多帶入最近 6 輪。連續修改可調高，設為 0 會略過歷史問答和摘要，記憶另行控制。",
    "One question and answer count as a turn. Raise the default of 6 for ongoing edits. Set 0 to skip previous turns and summaries. Memory is separate.",
    "質問と回答で 1 往復です。連続編集では既定の 6 より増やせます。0 で履歴と要約を省きます。記憶は別設定です。",
    "문답 한 쌍이 1회입니다. 연속 편집 시 기본 6회보다 늘려 보세요. 0이면 이전 문답과 요약을 제외합니다. 기억은 별도입니다."
  ],
  "上下文窗口": [
    "按服务端实际启用的 Token 容量填写，默认 32768。长文超限时先核对模型配置，单独调大这里不会扩大模型容量。",
    "依伺服器實際啟用的 Token 容量填寫，預設 32768。長文超限時先核對模型設定，調高此值無法擴充模型容量。",
    "Enter the actual token window enabled on the server. The default is 32,768. Increasing this estimate alone cannot expand the model’s capacity.",
    "サーバーで有効なトークン数を入力します。既定は 32768 です。長文が収まらないときはモデル側の上限も確認してください。",
    "서버에 설정된 실제 토큰 수를 입력하세요. 기본값은 32768입니다. 긴 글이 넘칠 때 이 수치만 올려도 모델 용량은 늘지 않습니다."
  ],
  "输出预留": [
    "为回复留出 Token，默认 4096。需要长篇改写时可调大，能带入的原文和历史会相应减少。",
    "為回覆預留 Token，預設 4096。長篇改寫時可調高，可帶入的原文和歷史會相應減少。",
    "Reserve tokens for the answer, 4,096 by default. Raise it for long rewrites, leaving less room for source text and history.",
    "回答用に既定で 4096 トークンを確保します。長い書き換えでは増やせますが、本文と履歴の枠は減ります。",
    "답변을 위해 기본 4096토큰을 남겨 둡니다. 긴 글을 다시 쓸 때 늘리면 원문과 기록에 쓸 공간은 줄어듭니다."
  ],
  "历史占比上限 (%)": [
    "限制历史问答和摘要占上下文窗口的比例，默认 30%。审阅长文时可降低，给本次正文留出更多空间。",
    "限制歷史問答與摘要占上下文視窗的比例，預設 30%。審閱長文時可調低，為本次原文留出空間。",
    "Cap past exchanges and summaries at 30% of the window by default. Lower it to make room for long documents.",
    "過去の会話と要約に使う割合です。既定は 30% です。長文のレビューでは下げると本文の枠が増えます。",
    "이전 문답과 요약이 차지할 비율로 기본값은 30%입니다. 긴 문서 검토 시 낮춰 본문 공간을 확보하세요."
  ],
  "压缩阈值 (%)": [
    "控制何时开始尝试压缩较早的对话，默认 75%。连续长聊可降低阈值，让摘要更早介入。需先开启上下文压缩。",
    "控制何時嘗試壓縮較早的對話，預設 75%。長時間交談可調低，讓摘要更早介入。需先開啟上下文壓縮。",
    "With compression on, lower the default 75% threshold to start summarizing older turns earlier in long chats.",
    "圧縮を有効にした状態で既定の 75% より下げると、長い会話で早めに過去の内容を要約します。",
    "압축이 켜져 있을 때 기본 75%보다 낮추면 긴 대화에서 이전 문답을 더 일찍 요약합니다."
  ],
  "摘要长度上限": [
    "限制旧对话摘要的 Token 数，默认 2048。需要保留较多决策细节时可调高，摘要也会占用历史额度。",
    "限制舊對話摘要的 Token 數，預設 2048。要保留更多決策細節可調高，摘要也會占用歷史額度。",
    "Limit earlier chat summaries to 2,048 tokens by default. Increase for detailed decisions, within the history budget.",
    "過去の要約は既定で最大 2048 トークンです。決定事項が多い場合は履歴の枠内で増やします。",
    "이전 대화 요약은 기본 최대 2048토큰입니다. 결정 사항이 많다면 기록 한도 안에서 늘리세요."
  ],
  "上下文压缩": [
    "将较早的问答归纳为摘要。想减少额外请求选本地规则，需要模型归纳可选 AI 智能压缩，可能计费。短聊可关闭。",
    "將較早的問答整理為摘要。要減少額外請求可選本機規則，需要模型整理可選 AI 智慧壓縮，可能計費。短聊可關閉。",
    "Summarize older exchanges using local rules or the current AI service, which may charge for extra requests. Turn off for short chats.",
    "古い会話を要約します。追加通信を避けるにはローカル規則を選びます。AI 圧縮は有料の場合があります。短い会話ではオフにできます。",
    "이전 대화를 요약합니다. 추가 요청을 줄이려면 로컬 규칙을 사용하세요. AI 압축은 요금이 발생할 수 있습니다. 짧은 대화에서는 끄세요."
  ],
  "启用 AI 记忆": [
    "开启后，符合范围的偏好可随提问发送给模型。暂时不想带入偏好时关闭，已有记忆会保留。",
    "開啟後，符合範圍的偏好可隨提問傳給模型。暫時不想帶入時可關閉，已有記憶會保留。",
    "Enable to send matching preferences with requests. Turn off to pause use without deleting saved memories.",
    "有効にすると範囲に合う好みを質問と一緒に送ります。一時的に止めても保存済みの記憶は残ります。",
    "켜면 범위에 맞는 선호 사항을 질문과 함께 전송합니다. 잠시 끄더라도 저장한 기억은 남습니다."
  ],
  "搜索记忆": [
    "输入记忆内容中的关键词，例如「标题」，查找并修改已有偏好。清空关键词即可恢复列表。",
    "輸入記憶中的關鍵字，例如「標題」，尋找並修改已有偏好。清空即可還原清單。",
    "Type a keyword such as “headings” to find and edit a preference. Clear the search to reset the list.",
    "「見出し」など記憶内の語句を入力して編集対象を探します。空欄に戻すと一覧に戻ります。",
    "‘제목’ 같은 키워드로 수정할 기억을 찾으세요. 검색어를 지우면 목록이 복원됩니다."
  ],
  "筛选记忆": [
    "按范围筛选记忆。想集中审核导入的记忆或智能建议时选「待确认」，筛选不会修改记忆。",
    "依範圍篩選記憶。要集中檢閱匯入的記憶或智慧建議可選「待確認」，篩選不會修改記憶。",
    "Filter by scope, or select pending items to review imported memories and suggestions. Filtering leaves memories unchanged.",
    "範囲で絞り込めます。取り込んだ記憶や提案をまとめて確認するには保留中を選びます。記憶自体は変わりません。",
    "범위로 필터링하세요. 가져온 기억이나 추천을 검토하려면 확인 대기를 선택하세요. 기억 자체는 바뀌지 않습니다."
  ],
  "记忆内容": [
    "用一句明确的话写下可复用的偏好，例如「技术文档中的 API 名称保留英文」。请勿填写密钥或敏感信息。",
    "用一句明確的話寫下可重用的偏好，例如「技術文件中的 API 名稱保留英文」。請勿填寫金鑰或敏感資訊。",
    "Write one reusable preference, such as “Keep API names in English”. Omit credentials and sensitive information.",
    "「API 名は英語のままにする」など繰り返し使う好みを一文で書きます。キーや機密情報は入力しないでください。",
    "‘API 이름은 영어로 유지’처럼 재사용할 선호 사항을 한 문장으로 적으세요. 키와 민감한 정보는 빼세요."
  ],
  "作用范围": [
    "决定哪些对话可以使用这条记忆。通用偏好选全局，项目规范选工作区，单篇文章的要求选文档或会话。",
    "決定哪些對話可以使用這條記憶。通用偏好選全域，專案規範選工作區，單篇文章的要求選文件或會話。",
    "Choose where the memory applies. Use global for general preferences, workspace for project rules, or a document or chat for a specific task.",
    "共通の好みは全体、プロジェクト規則はワークスペース、個別の指定は文書や会話を選びます。",
    "공통 선호는 전체, 프로젝트 규칙은 작업 공간, 개별 요구 사항은 문서나 대화로 범위를 정하세요."
  ],
  "关联对象": [
    "从列表选定具体的工作区、文档或会话。多个项目使用不同术语时，请核对目标再保存。",
    "從清單指定工作區、文件或會話。多個專案使用不同術語時，請核對對象再儲存。",
    "Select the exact workspace, document or chat. Check the target before saving project-specific terminology.",
    "対象のワークスペース、文書、会話を一覧から選びます。専用の用語を保存するときは対象を確認します。",
    "목록에서 작업 공간, 문서 또는 대화를 고르세요. 프로젝트별 용어를 저장하기 전에 대상을 확인하세요."
  ],
  "分类": [
    "按用途选择分类，例如将名词译法归入专业术语。同一范围内已有同类记忆时，保存前可检查是否需要替换。",
    "依用途選擇分類，例如將名詞譯法歸入專業術語。同一範圍已有同類記憶時，可確認是否取代。",
    "Group a translation under terminology, for example. Review related entries in the same scope before replacing them.",
    "訳語には専門用語など用途に合う分類を選びます。同じ範囲の関連項目を確認してから置き換えます。",
    "번역어는 전문 용어처럼 용도별 분류를 고르세요. 같은 범위의 관련 기억을 확인한 뒤 교체할 수 있습니다."
  ],
  "优先级": [
    "同一范围内有多条记忆时，优先级会影响选取顺序。关键写作要求可设为高，偶尔参考的偏好设为低。",
    "同一範圍有多條記憶時，優先順序影響選取。重要寫作要求可設高，偶爾參考的偏好設低。",
    "Influence ordering within a scope. Set key writing rules to high and occasional preferences to low.",
    "同じ範囲での選択順に影響します。重要な執筆ルールは高、参考程度の好みは低にします。",
    "같은 범위 안의 선택 순서에 영향을 줍니다. 핵심 규칙은 높게, 참고용 선호는 낮게 설정하세요."
  ],
  "启用": [
    "勾选后这条记忆才可参与匹配。项目搁置时取消勾选并保存，以后可重新启用。",
    "勾選後這條記憶才會參與比對。專案暫停時取消勾選並儲存，日後可重新啟用。",
    "Allow this memory to be considered. Uncheck and save to pause it while a project is on hold.",
    "選ぶと記憶が候補に入ります。プロジェクト休止時にはチェックを外して保存し、後で再開できます。",
    "기억을 후보에 포함합니다. 프로젝트를 중단할 때는 선택을 해제하고 저장한 뒤 나중에 다시 켜세요."
  ],
  "优先携带": [
    "勾选后在同一范围内优先选取这条记忆，适合常用规范。仍受模型限制、有效期和剩余空间影响。",
    "勾選後在同一範圍內優先選取這條記憶，適合常用規範。仍受模型限制、有效期和剩餘空間影響。",
    "Favor a recurring rule within its scope. Model restrictions, expiry and available space still apply.",
    "同じ範囲でよく使う規則を優先します。モデルの制限や期限、空き容量は引き続き適用されます。",
    "같은 범위에서 자주 쓰는 규칙을 우선합니다. 모델 제한, 만료일, 남은 공간은 계속 적용됩니다."
  ],
  "允许的模型（留空为全部）": [
    "只勾选可接收这条记忆的模型，例如公司内网模型。全部留空表示所有模型都可使用。",
    "只勾選可接收這條記憶的模型，例如公司內網模型。全部留空表示所有模型都可使用。",
    "Select only models allowed to receive this memory, such as an internal server. Leave all unchecked to allow every model.",
    "社内モデルなど、記憶を送信してよいモデルだけを選びます。未選択の場合は全モデルが対象です。",
    "사내 모델처럼 이 기억을 받을 수 있는 모델만 선택하세요. 모두 비우면 모든 모델이 사용할 수 있습니다."
  ],
  "标准": [
    "日常联网使用可选此项并保存。允许 HTTPS 模型服务和远程资源，本机模型也可用 HTTP。",
    "平時連網可選此項並儲存。允許 HTTPS 模型服務和遠端資源，本機模型也能使用 HTTP。",
    "Select and save for regular online use. Allows HTTPS model services and remote resources, plus HTTP for local models.",
    "通常のオンライン利用向けです。選んで保存すると HTTPS のモデルとリモート資源、端末内の HTTP モデルを許可します。",
    "일반 온라인 사용 시 선택하고 저장하세요. HTTPS 모델과 원격 리소스, 로컬 HTTP 모델을 허용합니다."
  ],
  "内网": [
    "公司私有部署时选此项，填写允许的服务地址再保存。仅允许本机和清单中的服务，建议使用 HTTPS。",
    "公司私有部署時選此項，填寫允許的服務位址再儲存。只允許本機和清單中的服務，建議使用 HTTPS。",
    "For private deployments, list approved services and save. Access is limited to this device and those services. Prefer HTTPS.",
    "社内利用では許可する接続先を登録して保存します。端末内と登録先だけを許可します。HTTPS を推奨します。",
    "사내 환경에서는 허용할 주소를 입력하고 저장하세요. 기기와 목록에 있는 서비스만 허용합니다. HTTPS를 권장합니다."
  ],
  "离线": [
    "处理敏感文档时选择并保存，只允许本机服务。外部模型、网络图片和外部链接将被阻止。",
    "處理敏感文件時選取並儲存，只允許本機服務。外部模型、網路圖片和外部連結將被封鎖。",
    "For sensitive work, select and save to allow only local services. External models, remote images and external links are blocked.",
    "機密文書を扱うときに選び保存します。端末内のみ許可し、外部モデル、ネット画像、外部リンクを遮断します。",
    "민감한 작업 시 선택하고 저장하면 로컬 서비스만 허용합니다. 외부 모델, 원격 이미지와 외부 링크는 차단됩니다."
  ],
  "允许的服务地址": [
    "每行填写一个协议、主机和必要的端口，例如 https://ai.intra:8443。这里省略 /v1 等路径，完整基础地址填在模型服务中。",
    "每行填寫一組協定、主機和必要的連接埠，例如 https://ai.intra:8443。此處省略 /v1 等路徑，完整基礎位址請填在模型服務。",
    "Enter one origin per line, for example https://ai.intra:8443. Keep paths such as /v1 in the model settings only.",
    "https://ai.intra:8443 のように接続元を 1 行ずつ入力します。/v1 などのパスはモデル設定だけに記入します。",
    "한 줄에 https://ai.intra:8443처럼 주소를 하나씩 입력하세요. /v1 같은 경로는 모델 설정에만 입력하세요."
  ],
  "全部迁移": [
    "换电脑时一次导出下方五类数据。导入时选恢复位置，会新建目录、更新关联路径、替换本机设置并合并历史和对话。",
    "換電腦時一次匯出下方五類資料。匯入時選還原位置，會新建目錄、更新關聯路徑、取代本機設定並合併歷史和對話。",
    "Move all five categories to a new device. Choose a destination to create a folder and remap paths. Import replaces settings and merges history and chats.",
    "機種変更時に全 5 種類をまとめます。復元先に新しいフォルダーを作り、パスを更新し、設定を置き換えて履歴と会話を統合します。",
    "새 기기로 다섯 종류를 함께 옮깁니다. 복원 위치에 폴더를 만들고 경로를 바꾸며 설정은 교체하고 기록과 대화는 병합합니다."
  ],
  "原文件与工作区": [
    "只搬文档时选此项。导出工作区文件、空目录和临时 Markdown 文件，跳过符号链接和备份文件。导入时指定恢复位置。",
    "只搬文件時選此項。匯出工作區檔案、空目錄和臨時 Markdown，略過符號連結和備份檔。匯入時指定還原位置。",
    "Move workspace files, empty folders and temporary Markdown files to a chosen destination. Symbolic links and backup files are skipped.",
    "文書だけを移す場合に選びます。復元先を指定すると空フォルダーや一時 Markdown も復元します。リンクとバックアップは除外します。",
    "문서만 옮길 때 선택하세요. 복원할 위치에 작업 공간 파일, 빈 폴더와 임시 Markdown을 복원합니다. 심볼릭 링크와 백업은 제외합니다."
  ],
  "全局配置": [
    "重装后恢复语言、皮肤、模型、密钥和各项规则。导入会替换本机配置，聊天内容需另选「聊天记录」。请妥善保管备份。",
    "重裝後還原語言、主題、模型、金鑰與各項規則。匯入會取代本機設定，聊天內容請另選「聊天記錄」。請妥善保管備份。",
    "Restore preferences, models, keys and rules after reinstalling. Import replaces local settings. Keep the file secure and migrate chats separately.",
    "再インストール後に言語、テーマ、モデル、キーや規則を復元します。設定は上書きされ、会話は別途移します。ファイルを大切に保管してください。",
    "재설치 후 언어, 테마, 모델, 키와 규칙을 복원합니다. 기존 설정을 교체하며 대화는 별도로 옮깁니다. 파일을 안전하게 보관하세요."
  ],
  "全部历史版本": [
    "需要保留修订轨迹时，导出所有文档版本、草稿、图片快照和备注等。导入会合并去重，原文件保持不变。",
    "要保留修訂歷程時，匯出所有文件版本、草稿、圖片快照與備註等。匯入會合併去重，原檔不變。",
    "Preserve revisions, drafts, image snapshots and notes for all documents. Import merges unique versions and leaves source files intact.",
    "全ファイルの版、下書き、画像、メモなどを移せます。重複を除いて履歴を統合し、元の文書は変更しません。",
    "모든 문서의 버전, 초안, 이미지 스냅샷과 메모를 보관합니다. 가져오면 중복을 제외해 병합하며 원본은 유지합니다."
  ],
  "聊天记录": [
    "迁移会话、记忆、摘要和已保存附件，不含临时对话或密钥。导入后与本机记录合并，授权后才能用于模型。",
    "移轉會話、記憶、摘要和已儲存附件，不含臨時對話或金鑰。匯入後與本機記錄合併，授權後才能供模型使用。",
    "Move chats, memories, summaries and saved attachments. Temporary chats and keys are excluded. Authorize merged content before using it with a model.",
    "会話、記憶、要約、保存済みの添付を統合します。一時チャットとキーは含みません。モデルでの使用には承認が必要です。",
    "대화, 기억, 요약과 저장한 첨부를 병합합니다. 임시 대화와 키는 제외됩니다. 모델에서 사용하려면 승인하세요."
  ],
  "知识库索引": [
    "换机后想直接搜索已有资料，可导入索引快照。需要继续同步原文时重新指定来源，原文件可通过「全部迁移」一起带走。",
    "換機後想直接搜尋既有資料，可匯入索引快照。需繼續同步原文時重新指定來源，原檔可用「全部遷移」一起移轉。",
    "Import a snapshot to search immediately on a new device. Reconnect sources to resume syncing, or use full migration to include the originals.",
    "新端末ですぐ検索するには索引を取り込みます。同期を再開するにはソースを指定し直します。元ファイルも移すには一括移行を使います。",
    "새 기기에서 바로 검색하려면 색인을 가져오세요. 동기화하려면 원본을 다시 지정하세요. 파일까지 옮기려면 전체 이전을 사용하세요."
  ],
  "备份密码": [
    "导出时设置至少 8 位的密码，导入时输入同一密码。请与备份分开保存，遗失后无法找回。",
    "匯出時設定至少 8 個字元的密碼，匯入時輸入相同密碼。請與備份分開保存，遺失後無法找回。",
    "Choose at least 8 characters on export. Enter the same password to restore. Store it separately as it cannot be recovered.",
    "書き出し時に 8 文字以上で設定し、復元時に同じパスワードを入力します。復旧できないためバックアップとは別に保管してください。",
    "내보낼 때 8자 이상으로 정하고 복원할 때 같은 암호를 입력하세요. 분실 시 복구할 수 없으니 백업과 따로 보관하세요."
  ],
  "再次输入密码": [
    "再次输入上方的备份密码，防止输错导致无法恢复。若提示不一致，请检查大小写和空格。",
    "再次輸入上方的備份密碼，避免輸錯導致無法還原。若不一致請檢查大小寫和空格。",
    "Repeat the backup password to catch typing errors before export. Check case and spaces if the two entries differ.",
    "復元できなくなるのを防ぐため同じパスワードをもう一度入力します。大文字、小文字や空白を確認してください。",
    "잘못 입력하지 않도록 같은 암호를 다시 입력하세요. 일치하지 않으면 대소문자와 공백을 확인하세요."
  ],
  "已排除的文件": [
    "旧版已排除的文件仍不记录。取消排除后，后续编辑将自动记录。",
    "舊版已排除的檔案仍不記錄。取消排除後，後續編輯將自動記錄。",
    "Previously excluded files stay excluded. Remove an exclusion to record future edits automatically.",
    "以前に除外したファイルは記録されません。除外を解除すると、その後の編集が自動記録されます。",
    "기존에 제외한 파일은 계속 기록하지 않습니다. 제외를 해제하면 이후 편집 내용이 자동으로 기록됩니다."
  ],
  "已用空间": [
    "查看文档历史、图片、草稿和回收站占用的空间。接近上限时，打开「管理存储空间」查看大文件或清理旧记录。",
    "查看文件歷史、圖片、草稿與回收筒的用量。接近上限時，開啟「管理儲存空間」查看大檔或清理舊記錄。",
    "Check usage by versions, images, drafts and trash. Near the limit, open storage management to inspect large files or clean up.",
    "履歴、画像、下書き、ゴミ箱の使用量を確認します。上限に近づいたらストレージ管理で大きなファイルを確認します。",
    "기록, 이미지, 초안과 휴지통의 용량입니다. 한도에 가까우면 저장 공간 관리에서 큰 파일을 확인하고 정리하세요."
  ],
  "恢复默认设置": [
    "重置自动记录、保留期限和空间上限。点击保存后生效，已有版本保留。",
    "重設自動記錄、保留期限和空間上限。按下儲存後生效，既有版本保留。",
    "Reset automatic recording, retention and storage limits. Save to apply. Existing versions are kept.",
    "自動記録、保存期間、容量の上限を初期値に戻します。保存すると適用され、既存の履歴は保持されます。",
    "자동 기록, 보관 기간 및 저장 한도를 초기화합니다. 저장하면 적용되며 기존 버전은 유지됩니다."
  ],
  "管理存储空间": [
    "查找历史占用较多的文档，点击文件查看详情。多个版本共享的资源只计一次，可释放一栏显示文档独占空间。",
    "找出占用較多空間的文件，點檔案查看詳情。共享資源只計一次，可釋放欄顯示獨占空間。",
    "Select a large document to see its versions. Shared data counts once, and reclaimable space shows only data unique to the document.",
    "容量の大きい文書を選んで履歴を確認します。共有データは一度だけ数え、解放可能な量には専用データのみを表示します。",
    "용량이 큰 문서를 눌러 기록을 확인하세요. 공유 데이터는 한 번만 계산하며 회수 가능한 공간에는 단독 사용량만 표시합니다."
  ],
  "使用全局设置": [
    "勾选后该文件沿用全局历史规则。重要文档需要更密集的草稿时，取消勾选并单独设置。",
    "勾選後檔案沿用全域歷史規則。重要文件需要更密集的草稿時，取消勾選並個別設定。",
    "Use global history rules for this file. Uncheck to set more frequent drafts for an important document.",
    "このファイルに全体の履歴設定を使います。重要な文書で下書きを頻繁に保存する場合はチェックを外して変更します。",
    "전체 기록 규칙을 따릅니다. 중요한 문서의 초안을 자주 저장하려면 선택을 해제하고 따로 설정하세요."
  ],
  "history.check.save": [
    "勾选后保存文档时会为内容变化创建版本。适合按保存节点回看修订，频繁保存可搭配合并间隔。",
    "勾選後儲存有變動的文件會建立版本。適合回顧修訂，頻繁儲存可搭配合併間隔。",
    "Enable to capture changes on save. If you save frequently, use a merge interval to group nearby saves.",
    "保存した変更を版として残すにはオンにします。頻繁に保存する場合は結合間隔も設定します。",
    "저장한 변경을 버전으로 남기려면 켜세요. 자주 저장한다면 병합 간격도 설정하세요."
  ],
  "history.merge": [
    "短时间内连续保存可合并为一个版本，默认 60 秒。想分别保留每次有变化的保存，可选关闭。",
    "短時間連續儲存可合併為一個版本，預設 60 秒。要分開保留每次變更可選關閉。",
    "Group rapid saves into one version, within 60 seconds by default. Turn off to keep distinct saves separately.",
    "連続した保存を既定で 60 秒以内ならまとめます。変更ごとに残すにはオフにします。",
    "기본 60초 안에 연속 저장한 내용을 한 버전으로 합칩니다. 각 변경을 따로 남기려면 끄세요."
  ],
  "history.check.draft": [
    "长时间写作时勾选，定期为未保存的修改创建可恢复的快照。草稿不会代替你保存原文件。",
    "長時間寫作時勾選，定期為未儲存的修改建立可復原的快照。草稿不會代替你儲存原檔。",
    "Enable periodic snapshots of unsaved changes for long writing sessions. Continue saving the source file normally.",
    "長時間の執筆中に未保存の編集を定期記録します。元ファイルは通常どおり保存してください。",
    "긴 작업 중 저장하지 않은 변경을 주기적으로 기록합니다. 원본 파일은 평소처럼 저장하세요."
  ],
  "history.draft": [
    "设置草稿快照间隔，默认 5 分钟。密集修改时可缩短，想减少快照数量可延长。",
    "設定草稿快照間隔，預設 5 分鐘。密集修改可縮短，想減少快照數量可延長。",
    "Set the draft interval in minutes. Shorten the default 5 minutes for intensive edits, or lengthen it for fewer snapshots.",
    "下書きの間隔は既定で 5 分です。頻繁な編集では短く、記録を減らすなら長くします。",
    "초안 간격은 기본 5분입니다. 집중 편집 시 줄이고 스냅샷 수를 줄이려면 늘리세요."
  ],
  "history.check.ai": [
    "应用 AI 的改写前保留当前版本，方便对比或还原。整篇润色或批量修改前建议开启。",
    "套用 AI 改寫前保留目前版本，方便比較或還原。全文潤稿或大量修改前建議開啟。",
    "Save a version before AI edits so you can compare or restore the text. Enable before rewriting a full document.",
    "AI の変更前に比較や復元用の版を残します。全文を書き換える前に有効にします。",
    "AI 수정 전에 비교나 복원용 버전을 만듭니다. 문서 전체를 다듬기 전에 켜 두세요."
  ],
  "history.check.external": [
    "勾选后，检测到其他程序对原文件的修改时也会记录版本。适合同一文件在多个编辑器中轮流编辑。",
    "勾選後，偵測到其他程式修改原檔時也會記錄版本。適合在多個編輯器輪流編輯。",
    "Record detected changes made by other apps. Enable when alternating between editors on the same file.",
    "外部の変更を検出したときも版を記録します。複数のエディターを使う場合に有効にします。",
    "다른 앱에서 변경한 내용을 감지하면 기록합니다. 같은 파일을 여러 편집기로 편집할 때 켜세요."
  ],
  "history.check.watchImages": [
    "勾选后会检查引用的本地图片是否变化。替换同名截图、正文没有改动时，也能记录图片的新版本。",
    "勾選後會檢查引用的本機圖片。替換同名截圖而未修改本文時，也能記錄圖片的新版本。",
    "Watch linked local images for changes. Enable when replacing screenshots under the same filename without editing the text.",
    "参照先のローカル画像の変化を検出します。本文を変えずに同名画像を更新する場合に便利です。",
    "연결한 로컬 이미지의 변경을 확인합니다. 본문 수정 없이 같은 이름의 스크린샷을 바꿀 때 켜세요."
  ],
  "history.days": [
    "设置自动版本的保留天数，默认 90 天。长期项目可选永久以免按天过期，自动清理仍会合并时段内的密集记录。",
    "設定自動版本的保留天數，預設 90 天。長期專案可選永久避免到期，自動清理仍會精簡密集記錄。",
    "Automatic versions expire after 90 days by default. Choose forever for long projects. Auto cleanup may still thin frequent snapshots.",
    "自動版は既定で 90 日保存します。長期案件では無期限にできますが、自動整理による間引きは行われます。",
    "자동 버전은 기본 90일 보관합니다. 장기 작업은 영구를 선택하세요. 자동 정리는 여전히 잦은 기록을 줄일 수 있습니다."
  ],
  "history.trashDays": [
    "设置已移入历史回收站的文档记录保留多久，默认 30 天。需要更长恢复期可延长，选永久可避免按期清理。",
    "設定移入歷史回收筒的文件記錄保留多久，預設 30 天。要更長的復原期可延長，選永久可避免到期清理。",
    "Keep deleted document histories in the version trash for 30 days by default. Extend for more recovery time or choose forever to avoid expiry.",
    "履歴のゴミ箱の保存期間は既定で 30 日です。復元期間を延ばすか、無期限にして期限切れを防ぎます。",
    "문서 기록 휴지통의 기본 보관 기간은 30일입니다. 복원 기간을 늘리거나 만료되지 않도록 영구를 선택하세요."
  ],
  "history.quota": [
    "限制全部文档历史、图片和草稿等占用的本机空间，默认 5 GB。图片较多时可提高上限，自定义数值以 MB 为单位。",
    "限制所有文件歷史、圖片與草稿等占用的空間，預設 5 GB。圖片多時可提高上限，自訂值以 MB 為單位。",
    "Limit local version history, images and drafts to 5 GB by default. Increase for image-heavy documents. Enter custom values in MB.",
    "履歴、画像、下書きなどの合計上限は既定で 5 GB です。画像が多ければ増やします。任意の値は MB で入力します。",
    "기록, 이미지, 초안 등의 전체 한도는 기본 5 GB입니다. 이미지가 많다면 늘리세요. 직접 입력할 때는 MB 단위입니다."
  ],
  "history.check.cleanup": [
    "为节省空间可开启，按保留期限清理，并按小时、天、周逐步精简旧版本。重要节点可命名或加星标保护。",
    "要節省空間可開啟，依保留期限清理，並按小時、天、週逐步精簡舊版本。重要版本可命名或加星號保護。",
    "Save space by removing expired versions and thinning older snapshots by hour, day and week. Name or star versions to protect them.",
    "期限切れや古い版を時間、日、週単位で整理して容量を節約します。重要な版は名前やスターで保護します。",
    "만료된 버전과 오래된 기록을 시간, 일, 주 단위로 정리합니다. 중요한 버전에는 이름이나 별표를 붙여 보호하세요."
  ],
  "清理此前记录": [
    "选定日期后点击清理，移除当天零点以前可清理的普通版本。留空会按保留规则精简，操作前请核对数量。",
    "選日期後點清理，移除當日零點前可清理的一般版本。留空則依保留規則精簡，請先核對數量。",
    "Pick a date to remove eligible versions before that day. Leave blank to use retention rules. Review the count before confirming.",
    "指定日より前の対象版を整理します。空欄では保存規則を使います。確定前に件数を確認してください。",
    "선택한 날짜 이전의 정리 가능한 버전을 삭제합니다. 비우면 보관 규칙을 적용합니다. 확인 전에 개수를 점검하세요."
  ],
  "清理孤立资源": [
    "删除版本后若仍有多余占用，可点击清理已无历史版本引用的资源，文档原文件不受影响。",
    "刪除版本後若仍有多餘占用，可點選清理已無歷史版本參照的資源，原始文件不受影響。",
    "After deleting versions, reclaim space from resources that no history entry references. Original files stay intact.",
    "版を削除した後に、履歴から参照されなくなった資源を整理します。元ファイルには影響しません。",
    "버전을 삭제한 후 어떤 기록도 참조하지 않는 리소스를 정리하세요. 원본에는 영향이 없습니다."
  ],
  "包含命名、备注和星标版本": [
    "默认保留回收站中的受保护版本。确认无需恢复时才勾选，清理后这些版本会永久删除。",
    "預設保留回收筒中的受保護版本。確認無需復原時才勾選，清理後這些版本會永久刪除。",
    "Protected versions are kept by default. Check only if you want to permanently remove them when emptying the trash.",
    "保護された版は通常残ります。ゴミ箱から完全に削除してよい場合だけ選んでください。",
    "보호된 버전은 기본적으로 유지됩니다. 휴지통을 비울 때 영구 삭제해도 되는 경우에만 선택하세요."
  ],
};
