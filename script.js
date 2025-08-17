// 여권 사진 가이드 & 변환기
class PassportPhotoConverter {
    constructor() {
        this.video = document.getElementById('video');
        this.resultCanvas = document.getElementById('result-canvas');
        this.captureBtn = document.getElementById('capture-btn');
        this.flipBtn = document.getElementById('flip-btn');
        this.retakeBtn = document.getElementById('retake-btn');
        this.whiteBgBtn = document.getElementById('white-bg-btn');
        this.simpleBgBtn = document.getElementById('simple-bg-btn');
        this.downloadBtn = document.getElementById('download-btn');
        this.retryBtn = document.getElementById('retry-btn');
        this.maskControls = document.getElementById('mask-controls');
        this.maskThreshold = document.getElementById('mask-threshold');
        this.thresholdValue = document.getElementById('threshold-value');
        this.applyThreshold = document.getElementById('apply-threshold');

        // 파이썬 AI 서버 URL (환경에 따라 자동 설정)
        this.serverUrl = window.location.origin;
        
        this.cameraSection = document.getElementById('camera-section');
        this.resultSection = document.getElementById('result-section');
        this.errorSection = document.getElementById('error-section');
        this.errorMessage = document.getElementById('error-message');
        this.loadingStatus = document.getElementById('loading-status');
        
        this.stream = null;
        this.capturedImageData = null;
        this.processedImageData = null;
        this.pythonAIReady = false;
        this.isFlipped = true; // 기본적으로 좌우반전 상태
        
        // 여권 사진 규격 (공식 권장 사이즈)
        this.PASSPORT_WIDTH = 413;   // 413px (300dpi 기준)
        this.PASSPORT_HEIGHT = 513;  // 513px (300dpi 기준)
        this.FACE_MIN_HEIGHT = 380;  // 얼굴 최소 높이
        this.FACE_MAX_HEIGHT = 420;  // 얼굴 최대 높이
        
        this.init();
    }
    
    async init() {
        this.setupEventListeners();
        await this.initializePythonAI();
        await this.startCamera();
    }

    async initializePythonAI() {
        try {
            this.loadingStatus.textContent = '🐍 파이썬 AI 서버 연결 중...';

            // 파이썬 서버 상태 확인
            try {
                const response = await fetch(`${this.serverUrl}/health`);
                if (response.ok) {
                    const data = await response.json();
                    console.log('파이썬 서버 연결 성공:', data.message);
                    this.pythonAIReady = true;
                } else {
                    throw new Error('서버 응답 오류');
                }
            } catch (error) {
                console.warn('파이썬 서버 연결 실패:', error);
                this.pythonAIReady = false;
            }

            if (this.pythonAIReady) {
                this.loadingStatus.textContent = '🎯 최고급 AI 누끼따기 준비 완료!';
            } else {
                this.loadingStatus.textContent = '기본 배경 제거 모드로 동작합니다';
            }

            setTimeout(() => {
                this.loadingStatus.classList.add('hidden');
            }, 2000);

        } catch (error) {
            console.error('AI 초기화 오류:', error);
            this.loadingStatus.textContent = '기본 배경 제거 모드로 동작합니다';
            setTimeout(() => {
                this.loadingStatus.classList.add('hidden');
            }, 3000);
        }
    }


    
    setupEventListeners() {
        this.captureBtn.addEventListener('click', () => this.capturePhoto());
        this.flipBtn.addEventListener('click', () => this.toggleFlip());
        this.retakeBtn.addEventListener('click', () => this.retakePhoto());
        this.whiteBgBtn.addEventListener('click', () => this.applyAIBackgroundRemoval());
        this.simpleBgBtn.addEventListener('click', () => this.applySimpleBackgroundRemoval());
        this.downloadBtn.addEventListener('click', () => this.downloadPhoto());
        this.retryBtn.addEventListener('click', () => this.startCamera());

        // 임계값 조정 이벤트
        this.maskThreshold.addEventListener('input', (e) => {
            this.thresholdValue.textContent = e.target.value;
        });
        this.applyThreshold.addEventListener('click', () => this.applyCustomThreshold());
    }

    toggleFlip() {
        this.isFlipped = !this.isFlipped;
        this.updateVideoFlip();

        // 버튼 텍스트 업데이트
        this.flipBtn.textContent = this.isFlipped ? '🔄 좌우반전 ON' : '🔄 좌우반전 OFF';
    }

    updateVideoFlip() {
        if (this.isFlipped) {
            this.video.style.transform = 'scaleX(-1)';
        } else {
            this.video.style.transform = 'scaleX(1)';
        }
    }

    async startCamera() {
        try {
            // 로딩 상태 표시
            this.captureBtn.disabled = true;
            this.captureBtn.textContent = '카메라 준비 중...';

            // 기존 스트림이 있다면 정지
            if (this.stream) {
                this.stream.getTracks().forEach(track => track.stop());
            }

            // 브라우저 지원 확인
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('이 브라우저는 카메라 기능을 지원하지 않습니다.');
            }

            // 카메라 스트림 요청 (초고화질 설정)
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 1920, min: 1280 },
                    height: { ideal: 1080, min: 720 },
                    facingMode: 'user',
                    frameRate: { ideal: 30 }
                }
            });

            this.video.srcObject = this.stream;

            // 비디오 로드 완료 대기
            await new Promise((resolve) => {
                this.video.onloadedmetadata = resolve;
            });

            // 카메라 준비 완료
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';

            // 초기 좌우반전 상태 적용
            this.updateVideoFlip();
            this.flipBtn.textContent = this.isFlipped ? '🔄 좌우반전 ON' : '🔄 좌우반전 OFF';

            this.showSection('camera');

        } catch (error) {
            console.error('카메라 접근 오류:', error);
            this.handleCameraError(error);
        }
    }
    
    handleCameraError(error) {
        let message = '카메라에 접근할 수 없습니다.';
        let suggestion = '';

        if (error.name === 'NotAllowedError') {
            message = '카메라 권한이 거부되었습니다.';
            suggestion = '브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        } else if (error.name === 'NotFoundError') {
            message = '카메라를 찾을 수 없습니다.';
            suggestion = '카메라가 연결되어 있는지 확인하고 다시 시도해주세요.';
        } else if (error.name === 'NotReadableError') {
            message = '카메라가 다른 애플리케이션에서 사용 중입니다.';
            suggestion = '다른 애플리케이션을 종료하고 다시 시도해주세요.';
        } else if (error.name === 'OverconstrainedError') {
            message = '요청한 카메라 설정을 지원하지 않습니다.';
            suggestion = '다른 카메라를 사용하거나 브라우저를 업데이트해주세요.';
        } else if (error.message.includes('지원하지 않습니다')) {
            message = error.message;
            suggestion = 'Chrome, Firefox, Safari 등 최신 브라우저를 사용해주세요.';
        }

        this.errorMessage.innerHTML = `
            <strong>${message}</strong><br>
            <small style="color: #666; margin-top: 10px; display: block;">${suggestion}</small>
        `;

        // 버튼 상태 복원
        this.captureBtn.disabled = false;
        this.captureBtn.textContent = '촬영하기';

        this.showSection('error');
    }
    
    capturePhoto() {
        try {
            // 촬영 버튼 비활성화 및 상태 표시
            this.captureBtn.disabled = true;
            this.captureBtn.textContent = '처리 중...';

            // 비디오가 준비되었는지 확인
            if (this.video.videoWidth === 0 || this.video.videoHeight === 0) {
                throw new Error('카메라가 준비되지 않았습니다. 잠시 후 다시 시도해주세요.');
            }

            // 촬영 효과 (플래시)
            this.showCaptureEffect();

            // 임시 캔버스 생성하여 비디오 프레임 캡처
            const tempCanvas = document.createElement('canvas');
            const tempCtx = tempCanvas.getContext('2d');

            // 비디오 크기에 맞춰 캔버스 설정
            tempCanvas.width = this.video.videoWidth;
            tempCanvas.height = this.video.videoHeight;

            // 비디오 프레임을 캔버스에 그리기 (좌우반전 상태에 따라)
            if (this.isFlipped) {
                tempCtx.scale(-1, 1); // 좌우반전
                tempCtx.drawImage(this.video, -tempCanvas.width, 0);
            } else {
                tempCtx.drawImage(this.video, 0, 0);
            }

            // 캡처된 이미지 데이터 저장
            this.capturedImageData = tempCanvas.toDataURL('image/png');

            // 이미지 처리 및 결과 표시
            this.processAndDisplayImage();

        } catch (error) {
            console.error('사진 촬영 오류:', error);
            alert(error.message || '사진 촬영 중 오류가 발생했습니다.');

            // 버튼 상태 복원
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';
        }
    }

    showCaptureEffect() {
        // 플래시 효과 생성
        const flash = document.createElement('div');
        flash.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: white;
            z-index: 9999;
            opacity: 0.8;
            pointer-events: none;
        `;

        document.body.appendChild(flash);

        // 플래시 효과 제거
        setTimeout(() => {
            document.body.removeChild(flash);
        }, 150);
    }

    processAndDisplayImage() {
        if (!this.capturedImageData) return;

        // 이미지 로드
        const img = new Image();
        img.onload = () => {
            // 원본 이미지를 그대로 결과 캔버스에 표시 (크롭하지 않음)
            this.resultCanvas.width = img.width;
            this.resultCanvas.height = img.height;

            const ctx = this.resultCanvas.getContext('2d');
            ctx.drawImage(img, 0, 0);

            // 원본 이미지 데이터 저장
            this.processedImageData = this.resultCanvas.toDataURL('image/png');

            // 결과 섹션으로 전환
            this.showSection('result');

            // 촬영 버튼 상태 복원
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';
        };
        img.src = this.capturedImageData;
    }

    cropAndResizeImage(img) {
        // 결과 캔버스 설정
        this.resultCanvas.width = this.PASSPORT_WIDTH;
        this.resultCanvas.height = this.PASSPORT_HEIGHT;

        const ctx = this.resultCanvas.getContext('2d');

        // 원본 이미지 크기
        const originalWidth = img.width;
        const originalHeight = img.height;

        // 여권 사진 비율 (3.5:4.5 = 0.778)
        const targetRatio = this.PASSPORT_WIDTH / this.PASSPORT_HEIGHT;
        const sourceRatio = originalWidth / originalHeight;

        let sourceX, sourceY, sourceWidth, sourceHeight;

        // 여권 사진 규격에 맞게 중앙 크롭
        if (sourceRatio > targetRatio) {
            // 원본이 더 넓은 경우 - 좌우를 자름
            sourceHeight = originalHeight;
            sourceWidth = originalHeight * targetRatio;
            sourceX = (originalWidth - sourceWidth) / 2;
            sourceY = 0;
        } else {
            // 원본이 더 높은 경우 - 상하를 자름
            sourceWidth = originalWidth;
            sourceHeight = originalWidth / targetRatio;
            sourceX = 0;
            sourceY = Math.max(0, (originalHeight - sourceHeight) / 2);
        }

        // 얼굴이 적절한 크기가 되도록 스케일 조정
        // 가이드라인 기준으로 얼굴이 화면의 약 70-80% 정도 차지하도록 조정
        const faceScaleFactor = 0.85; // 얼굴 크기 조정 비율
        const adjustedWidth = sourceWidth * faceScaleFactor;
        const adjustedHeight = sourceHeight * faceScaleFactor;
        const adjustedX = sourceX + (sourceWidth - adjustedWidth) / 2;
        const adjustedY = sourceY + (sourceHeight - adjustedHeight) / 4; // 얼굴이 상단에 위치하도록

        // 배경을 흰색으로 설정
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

        // 크롭된 이미지를 여권 사진 크기로 그리기
        ctx.drawImage(
            img,
            adjustedX, adjustedY, adjustedWidth, adjustedHeight,
            0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT
        );

        // 추가적인 흰색 배경 처리 (이미지 주변 영역)
        this.applyWhiteBackground(ctx);

        return this.resultCanvas.toDataURL('image/png');
    }

    applyWhiteBackground(ctx) {
        // 이미지 데이터 가져오기
        const imageData = ctx.getImageData(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);
        const data = imageData.data;

        // 배경 색상 감지 및 흰색으로 변경
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const alpha = data[i + 3];

            // 배경으로 판단되는 색상들을 흰색으로 변경
            // 1. 투명하거나 반투명한 픽셀
            // 2. 매우 어둡거나 밝은 배경색
            // 3. 회색 계열 배경
            const isBackground = (
                alpha < 255 || // 투명/반투명
                (r < 50 && g < 50 && b < 50) || // 매우 어두운 색
                (r > 200 && g > 200 && b > 200) || // 이미 밝은 색
                (Math.abs(r - g) < 30 && Math.abs(g - b) < 30 && Math.abs(r - b) < 30) // 회색 계열
            );

            if (isBackground) {
                data[i] = 255;     // R
                data[i + 1] = 255; // G
                data[i + 2] = 255; // B
                data[i + 3] = 255; // A
            }
        }

        // 수정된 이미지 데이터를 다시 캔버스에 적용
        ctx.putImageData(imageData, 0, 0);
    }

    async applyWhiteBackgroundToResult() {
        if (!this.capturedImageData) {
            alert('변환할 이미지가 없습니다.');
            return;
        }

        try {
            // 버튼 상태 변경
            this.whiteBgBtn.disabled = true;
            this.whiteBgBtn.textContent = '🐍 파이썬 AI 누끼따는 중...';

            if (this.pythonAIReady) {
                // 파이썬 AI 서버 사용
                await this.removeBackgroundWithPythonAI();
            } else {
                // 기본 방식으로 폴백
                this.removeBackgroundBasic();
            }

        } catch (error) {
            console.error('배경 변경 오류:', error);
            alert('배경 변경 중 오류가 발생했습니다. 간단 배경 제거를 시도해보세요.');
        } finally {
            // 버튼 상태 복원
            this.whiteBgBtn.disabled = false;
            this.whiteBgBtn.textContent = '🤖 AI 배경 제거';
        }
    }

    async removeBackgroundWithPythonAI() {
        try {
            console.log('🐍 파이썬 AI 서버로 배경 제거 시작...');

            // Base64를 Blob으로 변환
            const response = await fetch(this.capturedImageData);
            const blob = await response.blob();

            // FormData 생성
            const formData = new FormData();
            formData.append('image', blob, 'photo.jpg');

            // 파이썬 서버로 이미지 전송
            const apiResponse = await fetch(`${this.serverUrl}/api/remove-background`, {
                method: 'POST',
                body: formData
            });

            if (!apiResponse.ok) {
                const errorText = await apiResponse.text();
                throw new Error(`서버 오류 (${apiResponse.status}): ${errorText}`);
            }

            const result = await apiResponse.json();

            if (result.success) {
                // 결과 이미지를 캔버스에 그리기
                const img = new Image();
                img.onload = () => {
                    // 캔버스 크기 설정
                    this.resultCanvas.width = img.width;
                    this.resultCanvas.height = img.height;

                    const ctx = this.resultCanvas.getContext('2d');
                    ctx.clearRect(0, 0, img.width, img.height);

                    // 처리된 이미지 그리기
                    ctx.drawImage(img, 0, 0);

                    // 처리된 이미지 데이터 업데이트
                    this.processedImageData = this.resultCanvas.toDataURL('image/png');

                    alert('🎯 파이썬 AI 누끼따기 완료!\n✨ 완벽한 여권사진이 준비되었습니다!');
                };
                img.src = result.image;

                console.log('파이썬 AI 배경 제거 완료!');
            } else {
                throw new Error(result.message || '배경 제거 실패');
            }

        } catch (error) {
            console.error('파이썬 AI 배경 제거 오류:', error);

            if (error.message.includes('Failed to fetch')) {
                alert('파이썬 AI 서버에 연결할 수 없습니다.\n터미널에서 "python python_server.py" 실행 후 다시 시도해주세요.');
            } else {
                alert(`배경 제거 중 오류가 발생했습니다: ${error.message}`);
            }
            throw error;
        }
    }









    removeBackgroundBasic() {
        const ctx = this.resultCanvas.getContext('2d');

        // 현재 이미지 데이터 백업
        const currentImageData = ctx.getImageData(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

        // 새로운 캔버스에 흰색 배경 생성
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = this.PASSPORT_WIDTH;
        tempCanvas.height = this.PASSPORT_HEIGHT;
        const tempCtx = tempCanvas.getContext('2d');

        // 흰색 배경 그리기
        tempCtx.fillStyle = '#FFFFFF';
        tempCtx.fillRect(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

        // 기존 이미지를 흰색 배경 위에 합성
        tempCtx.putImageData(currentImageData, 0, 0);

        // 배경 색상 처리
        this.removeBackground(tempCtx);

        // 결과를 원본 캔버스에 복사
        ctx.clearRect(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);
        ctx.drawImage(tempCanvas, 0, 0);

        // 처리된 이미지 데이터 업데이트
        this.processedImageData = this.resultCanvas.toDataURL('image/png');
    }

    async applyAIBackgroundRemoval() {
        if (!this.capturedImageData) {
            alert('변환할 이미지가 없습니다.');
            return;
        }

        try {
            this.whiteBgBtn.disabled = true;
            this.whiteBgBtn.textContent = 'AI 처리 중...';

            // Base64 이미지를 Blob으로 변환
            const response = await fetch(this.capturedImageData);
            const blob = await response.blob();

            // FormData 생성
            const formData = new FormData();
            formData.append('image', blob, 'photo.jpg');

            // 서버로 이미지 전송
            console.log('서버로 이미지 전송 중...');
            const apiResponse = await fetch(`${this.serverUrl}/api/remove-background`, {
                method: 'POST',
                body: formData,
                headers: {
                    // CORS 헤더는 자동으로 처리됨
                }
            });

            if (!apiResponse.ok) {
                const errorText = await apiResponse.text();
                throw new Error(`서버 오류 (${apiResponse.status}): ${errorText}`);
            }

            const result = await apiResponse.json();

            if (result.success) {
                // 결과 이미지를 캔버스에 그리기 (서버에서 이미 여권사진 크기로 처리됨)
                const img = new Image();
                img.onload = () => {
                    // 서버에서 처리된 이미지 크기에 맞게 캔버스 설정
                    this.resultCanvas.width = img.width;
                    this.resultCanvas.height = img.height;

                    const ctx = this.resultCanvas.getContext('2d');
                    ctx.clearRect(0, 0, img.width, img.height);

                    // 서버에서 처리된 이미지를 그대로 그리기
                    ctx.drawImage(img, 0, 0);

                    // 처리된 이미지 데이터 업데이트
                    this.processedImageData = this.resultCanvas.toDataURL('image/png');

                    alert('🎯 AI 배경 제거 완료!\n✨ 여권사진 규격으로 자동 조정되었습니다.');
                };
                img.src = result.image;

                console.log('감지된 사람 영역:', result.regions);
            } else {
                throw new Error(result.error || '배경 제거 실패');
            }

        } catch (error) {
            console.error('AI 배경 제거 오류:', error);

            if (error.message.includes('Failed to fetch')) {
                alert('서버에 연결할 수 없습니다. 서버가 실행 중인지 확인해주세요.\n(터미널에서 "npm start" 실행)');
            } else {
                alert(`배경 제거 중 오류가 발생했습니다: ${error.message}`);
            }
        } finally {
            this.whiteBgBtn.disabled = false;
            this.whiteBgBtn.textContent = '🤖 AI 배경 제거';
        }
    }

    applySimpleBackgroundRemoval() {
        if (!this.capturedImageData) {
            alert('변환할 이미지가 없습니다.');
            return;
        }

        try {
            this.simpleBgBtn.disabled = true;
            this.simpleBgBtn.textContent = '처리 중...';

            // 원본 이미지를 여권사진 크기로 조정 후 배경 제거
            const img = new Image();
            img.onload = () => {
                // 여권사진 크기로 캔버스 설정
                this.resultCanvas.width = this.PASSPORT_WIDTH;
                this.resultCanvas.height = this.PASSPORT_HEIGHT;

                const ctx = this.resultCanvas.getContext('2d');
                ctx.clearRect(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

                // 이미지를 여권 사진 크기로 조정하여 그리기
                ctx.drawImage(img, 0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

                // 간단한 색상 기반 배경 제거
                this.removeBackgroundBasic();

                // 임계값 조정 컨트롤 표시
                this.maskControls.style.display = 'block';

                alert('간단 배경 제거 완료! 아래 슬라이더로 미세 조정 가능합니다.');

                // 버튼 상태 복원
                this.simpleBgBtn.disabled = false;
                this.simpleBgBtn.textContent = '⚡ 간단 배경 제거';
            };
            img.src = this.capturedImageData;

        } catch (error) {
            console.error('배경 제거 오류:', error);
            alert('배경 제거 중 오류가 발생했습니다.');
            this.simpleBgBtn.disabled = false;
            this.simpleBgBtn.textContent = '⚡ 간단 배경 제거';
        }
    }

    applyCustomThreshold() {
        if (!this.capturedImageData) {
            alert('원본 이미지가 없습니다.');
            return;
        }

        const threshold = parseInt(this.maskThreshold.value);

        // 원본 이미지로 다시 시작
        const img = new Image();
        img.onload = () => {
            // 기본 크롭 적용
            this.cropAndResizeImage(img);

            // 사용자 정의 임계값으로 배경 제거
            this.removeBackgroundWithThreshold(threshold);

            // 결과 업데이트
            this.processedImageData = this.resultCanvas.toDataURL('image/png');
        };
        img.src = this.capturedImageData;
    }

    removeBackgroundWithThreshold(threshold) {
        const ctx = this.resultCanvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);
        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];

            // 피부톤 감지
            const isPossibleSkin = (r > g && r > b && r > 95 && g > 40 && b > 20) ||
                                  (r > 220 && g > 210 && b > 170);

            // 밝기 계산
            const brightness = (r + g + b) / 3;

            // 배경으로 판단되는 조건
            const isBackground = !isPossibleSkin && (
                brightness < threshold * 0.5 || // 어두운 배경
                brightness > threshold * 1.5 || // 밝은 배경
                (Math.abs(r - g) < 30 && Math.abs(g - b) < 30) // 회색 계열
            );

            if (isBackground) {
                data[i] = 255;     // R
                data[i + 1] = 255; // G
                data[i + 2] = 255; // B
            }
        }

        ctx.putImageData(imageData, 0, 0);
    }

    removeBackground(ctx) {
        const imageData = ctx.getImageData(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);
        const data = imageData.data;

        // 개선된 배경 제거 알고리즘
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];

            // 피부톤 감지 (더 정확한 범위)
            const isPossibleSkin = (
                // 일반적인 피부톤
                (r > g && r > b && r > 95 && g > 40 && b > 20 && r < 255 && g < 220 && b < 180) ||
                // 밝은 피부톤
                (r > 220 && g > 210 && b > 170 && r < 255 && g < 255 && b < 230) ||
                // 어두운 피부톤
                (r > 80 && g > 60 && b > 40 && r > g && g >= b && r < 200)
            );

            // 머리카락/옷 색상 감지
            const isPossibleHairOrClothing = (
                // 어두운 머리카락
                (r < 100 && g < 100 && b < 100 && !(r > 200 && g > 200 && b > 200)) ||
                // 일반적인 옷 색상 (너무 밝지 않은)
                (r < 220 && g < 220 && b < 220 && !(Math.abs(r-g) < 20 && Math.abs(g-b) < 20 && r > 180))
            );

            // 명백한 배경 색상
            const isObviousBackground = (
                // 순백색 또는 매우 밝은 색상
                (r > 240 && g > 240 && b > 240) ||
                // 회색 계열 배경 (RGB 값이 매우 비슷하고 중간 밝기)
                (Math.abs(r - g) < 25 && Math.abs(g - b) < 25 && Math.abs(r - b) < 25 &&
                 r > 120 && r < 240) ||
                // 매우 어두운 배경
                (r < 40 && g < 40 && b < 40)
            );

            // 사람이 아닌 것으로 판단되는 경우 배경으로 처리
            const isLikelyBackground = isObviousBackground && !isPossibleSkin && !isPossibleHairOrClothing;

            if (isLikelyBackground) {
                data[i] = 255;     // R
                data[i + 1] = 255; // G
                data[i + 2] = 255; // B
                // 알파값은 유지
            }
        }

        ctx.putImageData(imageData, 0, 0);
    }

    displayResult(imageData) {
        // 결과 이미지 데이터 저장 (다운로드용)
        this.processedImageData = imageData;
    }
    
    retakePhoto() {
        // 캡처된 데이터 초기화
        this.capturedImageData = null;
        this.processedImageData = null;

        // 버튼 상태 복원
        this.captureBtn.disabled = false;
        this.captureBtn.textContent = '촬영하기';

        // 마스크 컨트롤 숨기기
        this.maskControls.style.display = 'none';

        // 카메라 섹션으로 돌아가기
        this.showSection('camera');
    }
    
    downloadPhoto() {
        if (!this.processedImageData) {
            alert('다운로드할 이미지가 없습니다.');
            return;
        }

        try {
            let imageData = this.processedImageData;
            let fileName = `passport_photo_413x513_300dpi_${new Date().getTime()}`;

            // 여권사진 규격에 맞춰 JPEG로 다운로드 (413x513px, 300dpi)
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            // 정확한 여권사진 규격 사이즈
            canvas.width = 413;
            canvas.height = 513;

            const img = new Image();
            img.onload = () => {
                // 흰색 배경 추가
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                // 이미지를 정확한 사이즈로 그리기
                ctx.drawImage(img, 0, 0, 413, 513);

                // 고품질 JPEG로 변환 (여권사진 규격)
                const jpegData = canvas.toDataURL('image/jpeg', 0.95);
                this.downloadFile(jpegData, `${fileName}.jpg`);

                // 다운로드 완료 메시지
                alert('📸 여권사진 다운로드 완료!\n\n규격: 413×513px\n해상도: 300dpi\n형식: JPEG\n\n여권 신청에 사용하실 수 있습니다.');
            };
            img.src = imageData;

        } catch (error) {
            console.error('다운로드 오류:', error);
            alert('이미지 다운로드 중 오류가 발생했습니다.');
        }
    }

    downloadFile(dataUrl, fileName) {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = dataUrl;

        // 임시로 DOM에 추가하고 클릭하여 다운로드 실행
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
    
    showSection(sectionName) {
        // 모든 섹션 숨기기
        this.cameraSection.classList.remove('active');
        this.resultSection.classList.remove('active');
        this.errorSection.classList.remove('active');
        
        // 선택된 섹션 표시
        switch (sectionName) {
            case 'camera':
                this.cameraSection.classList.add('active');
                break;
            case 'result':
                this.resultSection.classList.add('active');
                break;
            case 'error':
                this.errorSection.classList.add('active');
                break;
        }
    }
    
    // 리소스 정리
    cleanup() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
    }
}

// 페이지 로드 시 애플리케이션 시작
document.addEventListener('DOMContentLoaded', () => {
    const app = new PassportPhotoConverter();
    
    // 페이지 언로드 시 리소스 정리
    window.addEventListener('beforeunload', () => {
        app.cleanup();
    });
});
