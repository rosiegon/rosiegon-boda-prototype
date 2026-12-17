# BODA 프로토타입

감정을 말랑이 색으로 보여주는 앱 BODA의 클릭형 폰 프로토타입 모음이에요. 오리지날 프로토타입 하나와 시나리오 프로토타입 네 개가 있어요.

| 프로토타입 | 바로 열기 | 저장소 폴더 |
|---|---|---|
| 오리지날 (온보딩 → 홈 → 대화 → 스톤 → 트렌드 → 마이페이지) | [열기](https://claude.ai/artifact/CmEZMoSP7SQZs7XVTk6ZdF) | `/` (루트) |
| 회의 시나리오 (업무·관계 스트레스, 불안) | [열기](https://claude.ai/artifact/QC1VqUp1w1i1uKWRXjZ429) | `meeting/` |
| 기록 부담 덜기 ("매일매일 꾸준히 기록하는 것의 부담을 덜어준다") | [열기](https://claude.ai/artifact/HAXL8zgfSCKuee6wRXeshN) | `record/` |
| 사용자와 함께 만들어가는 서비스 (속상함 → 자책) | [열기](https://claude.ai/artifact/WDKmqeXjY9f2nLEZg8drnM) | `stress/` |
| 서비스와 대화하기 (부정적인 생각 해소, 슬픔) | [열기](https://claude.ai/artifact/VThzzvARS98cQ7mTScVjzr) | `talk/` |

각 폴더는 `index.html`, `jelly.js`, `assets/`를 따로 가진 완성본이에요. 시나리오마다 캡슐·눈 에셋이 조금씩 달라서 폴더를 나눴어요.

- 디자인 원본: 피그마 "26-2학기 공감각적경험디자인 팀플" Page20
- 오리지날 프로토타입 작업 기록과 디자인에 없어서 채운 결정들: [HISTORY.md](HISTORY.md)

## 로컬에서 실행

빌드 과정 없이 정적 파일로 동작해요.

```bash
python3 -m http.server 8000
# http://localhost:8000 (오리지날), /meeting/, /record/, /stress/, /talk/
```

## 구성

- `index.html`: 화면, 스타일, 화면 전환 로직 (시나리오 폴더도 같은 구조)
- `jelly.js`: 말랑이 젤리 물리 (누르기, 끌기, 출렁임, 점성도)
- `assets/`: 피그마에서 받은 이미지, 아이콘, GIF

## 조작

- 버튼을 탭하고, 소개 페이지는 좌우로 스와이프해요.
- 왼쪽 가장자리에서 스와이프하면 뒤로 가요.
- 홈 말랑이는 누르기, 꾹 누르기, 끌기에 반응해요.
