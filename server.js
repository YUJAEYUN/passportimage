const express = require('express');
const cors = require('cors');
const multer = require('multer');
const sharp = require('sharp');
const { OpenAI } = require('openai');

// OpenAI 클라이언트 초기화
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'your-api-key-here'
});

// Multer 설정 (메모리 저장)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB 제한
    }
});

const app = express();
const port = 3001;

// 미들웨어 설정
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 정적 파일 서빙 설정
app.use(express.static('.'));

// 이미지를 base64로 변환하는 함수
function bufferToBase64(buffer) {
    return buffer.toString('base64');
}

// OpenAI Vision API를 사용한 사람 감지 및 마스크 생성
async function generatePersonMask(imageBuffer) {
    try {
        const base64Image = bufferToBase64(imageBuffer);

        const response = await openai.chat.completions.create({
            model: "gpt-4o",
            messages: [
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: `Analyze this image and detect the person's silhouette for passport photo background removal. I need to preserve the person (face, hair, neck, shoulders, clothing) and only remove the background.

IMPORTANT: Respond ONLY with valid JSON. No additional text before or after.

{
  "person_outline": [
    {"x": 0.25, "y": 0.1},
    {"x": 0.5, "y": 0.05},
    {"x": 0.75, "y": 0.1},
    {"x": 0.8, "y": 0.5},
    {"x": 0.75, "y": 0.9},
    {"x": 0.25, "y": 0.9},
    {"x": 0.2, "y": 0.5}
  ],
  "face_center": {
    "x": 0.5,
    "y": 0.3
  },
  "bounding_box": {
    "x": 0.2,
    "y": 0.05,
    "width": 0.6,
    "height": 0.85
  },
  "confidence": 0.95
}

Requirements:
- person_outline: 7-10 key points around person's silhouette (clockwise, 0-1 coordinates)
- face_center: Center of face (between eyebrows and nose, 0-1 coordinates)
- bounding_box: Rectangle containing entire person (0-1 coordinates)
- confidence: Detection accuracy (0-1)
- Include hair, clothing, accessories
- Exclude background only`
                        },
                        {
                            type: "image_url",
                            image_url: {
                                url: `data:image/jpeg;base64,${base64Image}`
                            }
                        }
                    ]
                }
            ],
            max_tokens: 16384
        });

        const content = response.choices[0].message.content;
        console.log('OpenAI 응답:', content);

        // JSON 파싱 시도
        try {
            const parsed = JSON.parse(content);

            // 응답 검증 및 기본값 보완
            if (!parsed.bounding_box && !parsed.person_outline) {
                throw new Error('필수 데이터가 없습니다');
            }

            // 기본값 설정
            const result = {
                person_outline: parsed.person_outline || [
                    {x: 0.25, y: 0.1}, {x: 0.75, y: 0.1},
                    {x: 0.8, y: 0.5}, {x: 0.75, y: 0.9},
                    {x: 0.25, y: 0.9}, {x: 0.2, y: 0.5}
                ],
                face_center: {
                    x: Math.max(0, Math.min(1, parsed.face_center?.x || 0.5)),
                    y: Math.max(0, Math.min(1, parsed.face_center?.y || 0.3))
                },
                bounding_box: {
                    x: Math.max(0, Math.min(1, parsed.bounding_box?.x || 0.2)),
                    y: Math.max(0, Math.min(1, parsed.bounding_box?.y || 0.05)),
                    width: Math.max(0.1, Math.min(1, parsed.bounding_box?.width || 0.6)),
                    height: Math.max(0.1, Math.min(1, parsed.bounding_box?.height || 0.85))
                },
                confidence: Math.max(0, Math.min(1, parsed.confidence || 0.8))
            };

            console.log('파싱된 AI 분석 결과:', result);
            return result;

        } catch (parseError) {
            // JSON 파싱 실패 시 기본 실루엣 반환
            console.warn('JSON 파싱 실패, 기본 실루엣 사용');
            return {
                person_outline: [
                    {x: 0.25, y: 0.1},  // 머리 왼쪽
                    {x: 0.5, y: 0.05},  // 머리 정수리
                    {x: 0.75, y: 0.1},  // 머리 오른쪽
                    {x: 0.8, y: 0.4},   // 오른쪽 어깨
                    {x: 0.75, y: 0.9},  // 오른쪽 하단
                    {x: 0.25, y: 0.9},  // 왼쪽 하단
                    {x: 0.2, y: 0.4}    // 왼쪽 어깨
                ],
                face_center: {
                    x: 0.5,   // 가로 중앙
                    y: 0.3    // 얼굴 중심
                },
                bounding_box: {
                    x: 0.2,
                    y: 0.05,
                    width: 0.6,
                    height: 0.85
                },
                confidence: 0.6
            };
        }
    } catch (error) {
        console.error('OpenAI API 오류:', error);
        // API 실패 시 기본값 반환
        return {
            person_region: {
                x: 0.2,
                y: 0.1,
                width: 0.6,
                height: 0.8
            }
        };
    }
}

// 배경 제거 엔드포인트
app.post('/api/remove-background', upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: '이미지 파일이 필요합니다.' });
        }

        console.log('이미지 처리 시작...');
        
        // 이미지 메타데이터 가져오기
        const metadata = await sharp(req.file.buffer).metadata();
        const { width, height } = metadata;
        
        console.log(`이미지 크기: ${width}x${height}`);

        // OpenAI로 사람 영역 감지
        console.log('OpenAI로 사람 영역 분석 중...');
        const personRegions = await generatePersonMask(req.file.buffer);

        console.log('감지된 사람 영역:', personRegions);

        // 배경을 흰색으로 변경한 이미지 생성
        const resultBuffer = await removeBackgroundWithAI(req.file.buffer, personRegions, width, height);

        // Base64로 인코딩하여 응답
        const base64Result = bufferToBase64(resultBuffer);
        
        res.json({
            success: true,
            image: `data:image/png;base64,${base64Result}`,
            regions: personRegions
        });

    } catch (error) {
        console.error('배경 제거 오류:', error);
        res.status(500).json({ 
            error: '배경 제거 중 오류가 발생했습니다.',
            details: error.message 
        });
    }
});

// AI 분석 결과를 바탕으로 정확한 실루엣 배경 제거
async function removeBackgroundWithAI(imageBuffer, regions, width, height) {
    try {
        // 이미지 데이터 로드
        const { data, info } = await sharp(imageBuffer)
            .raw()
            .toBuffer({ resolveWithObject: true });

        // 새로운 이미지 데이터 생성
        const newData = Buffer.alloc(data.length);

        // AI 분석 결과에서 데이터 추출
        const boundingBox = regions.bounding_box || {x: 0.2, y: 0.05, width: 0.6, height: 0.85};
        const outline = regions.person_outline || [];
        const faceCenter = regions.face_center || {x: 0.5, y: 0.3};

        console.log('실루엣 분석:', {
            boundingBox,
            outlinePoints: outline.length,
            faceCenter
        });

        // 바운딩 박스 좌표 계산
        const bbox = {
            x: Math.floor(boundingBox.x * width),
            y: Math.floor(boundingBox.y * height),
            width: Math.floor(boundingBox.width * width),
            height: Math.floor(boundingBox.height * height)
        };

        // 실루엣 마스크 생성 (Point-in-Polygon 알고리즘 사용)
        function isPointInPolygon(x, y, polygon) {
            if (polygon.length < 3) return false;

            let inside = false;
            for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
                const xi = polygon[i].x * width;
                const yi = polygon[i].y * height;
                const xj = polygon[j].x * width;
                const yj = polygon[j].y * height;

                if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                    inside = !inside;
                }
            }
            return inside;
        }

        // 얼굴 중심점 계산
        const faceCenterX = Math.floor(faceCenter.x * width);
        const faceCenterY = Math.floor(faceCenter.y * height);

        // 픽셀 단위로 실루엣 기반 처리
        for (let py = 0; py < height; py++) {
            for (let px = 0; px < width; px++) {
                const pixelIndex = (py * width + px) * info.channels;

                // 현재 픽셀이 사람 실루엣 내부인지 확인
                let isInsidePerson = false;

                if (outline.length >= 3) {
                    // AI가 제공한 실루엣 사용
                    isInsidePerson = isPointInPolygon(px, py, outline);
                } else {
                    // 폴백: 바운딩 박스 + 색상 기반 판단
                    const isInBoundingBox = px >= bbox.x && px < (bbox.x + bbox.width) &&
                                          py >= bbox.y && py < (bbox.y + bbox.height);

                    if (isInBoundingBox) {
                        // 얼굴 중심으로부터의 거리
                        const distanceFromFace = Math.sqrt(
                            Math.pow(px - faceCenterX, 2) + Math.pow(py - faceCenterY, 2)
                        );
                        const maxDistance = Math.min(width, height) * 0.4;

                        // 현재 픽셀의 RGB 값
                        const r = data[pixelIndex];
                        const g = data[pixelIndex + 1];
                        const b = data[pixelIndex + 2];

                        // 사람일 가능성이 높은 색상인지 확인
                        const isPossiblePerson = (
                            // 피부톤 (다양한 색상)
                            (r > 80 && g > 60 && b > 40 && r > g && g >= b) ||
                            // 머리카락 (어두운 색상)
                            (r < 120 && g < 120 && b < 120) ||
                            // 옷 (일반적인 색상)
                            (r < 200 && g < 200 && b < 200) ||
                            // 얼굴 근처는 무조건 포함
                            (distanceFromFace < maxDistance * 0.6)
                        );

                        // 명백한 배경 색상 제외
                        const isObviousBackground = (
                            (r > 240 && g > 240 && b > 240) || // 흰색 배경
                            (Math.abs(r - g) < 15 && Math.abs(g - b) < 15 && r > 200) // 밝은 단색
                        );

                        isInsidePerson = isPossiblePerson && !isObviousBackground;
                    }
                }

                if (isInsidePerson) {
                    // 사람 실루엣 내부: 원본 픽셀 완전 보존
                    for (let c = 0; c < info.channels; c++) {
                        newData[pixelIndex + c] = data[pixelIndex + c];
                    }
                } else {
                    // 배경 영역: 순백색으로 설정
                    newData[pixelIndex] = 255;     // R
                    newData[pixelIndex + 1] = 255; // G
                    newData[pixelIndex + 2] = 255; // B
                    if (info.channels === 4) {
                        newData[pixelIndex + 3] = 255; // A (불투명)
                    }
                }
            }
        }

        // 처리된 데이터를 이미지로 변환하고 여권사진 최적화 적용
        let result = await sharp(newData, {
            raw: {
                width: width,
                height: height,
                channels: info.channels
            }
        })
        .png()
        .toBuffer();

        // 여권사진 크기로 리사이즈 및 최적화
        result = await sharp(result)
            .resize(350, 450, {
                fit: 'cover',
                position: 'center'
            })
            .sharpen() // 선명도 향상
            .normalise() // 밝기/대비 정규화
            .png({
                quality: 100,
                compressionLevel: 0
            })
            .toBuffer();

        return result;

    } catch (error) {
        console.error('배경 제거 처리 오류:', error);
        // 오류 발생 시 원본 이미지 반환
        return await sharp(imageBuffer).png().toBuffer();
    }
}

// 서버 시작
app.listen(port, () => {
    console.log(`서버가 http://localhost:${port}에서 실행 중입니다.`);
});
