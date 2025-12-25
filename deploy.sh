#!/bin/bash
set -e

# Configuration
REGION="us-east-1"
CLUSTER_NAME="clickthepal-cluster"
SERVICE_NAME="clickthepal-service"
TASK_FAMILY="clickthepal-task"

# Get AWS account ID
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
echo "AWS Account ID: $ACCOUNT_ID"

# ECR repository names
BACKEND_REPO="clickthepal-backend"
FRONTEND_REPO="clickthepal-frontend"

# Create ECR repositories if they don't exist
echo "Creating ECR repositories..."
aws ecr describe-repositories --repository-names $BACKEND_REPO --region $REGION 2>/dev/null || \
  aws ecr create-repository --repository-name $BACKEND_REPO --region $REGION

aws ecr describe-repositories --repository-names $FRONTEND_REPO --region $REGION 2>/dev/null || \
  aws ecr create-repository --repository-name $FRONTEND_REPO --region $REGION

# Login to ECR
echo "Logging in to ECR..."
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

# Build and push backend
echo "Building backend image..."
docker build -t $BACKEND_REPO:latest ./server
docker tag $BACKEND_REPO:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$BACKEND_REPO:latest
echo "Pushing backend image..."
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$BACKEND_REPO:latest

# Build and push frontend
echo "Building frontend image..."
docker build --build-arg VITE_API_BASE=https://YOUR_DOMAIN/api/ -t $FRONTEND_REPO:latest ./web
docker tag $FRONTEND_REPO:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$FRONTEND_REPO:latest
echo "Pushing frontend image..."
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$FRONTEND_REPO:latest

echo "Images pushed successfully!"
echo "Backend: $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$BACKEND_REPO:latest"
echo "Frontend: $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$FRONTEND_REPO:latest"
