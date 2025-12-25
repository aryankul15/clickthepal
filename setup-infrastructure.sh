#!/bin/bash
set -e

REGION="us-east-1"
CLUSTER_NAME="clickthepal-cluster"
SERVICE_NAME="clickthepal-service"
TASK_FAMILY="clickthepal-task"

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

echo "Setting up AWS infrastructure..."

# Create ECS cluster
echo "Creating ECS cluster..."
aws ecs describe-clusters --clusters $CLUSTER_NAME --region $REGION 2>/dev/null | grep -q $CLUSTER_NAME || \
  aws ecs create-cluster --cluster-name $CLUSTER_NAME --region $REGION

# Create CloudWatch log groups
echo "Creating CloudWatch log groups..."
aws logs create-log-group --log-group-name /ecs/clickthepal-backend --region $REGION 2>/dev/null || true
aws logs create-log-group --log-group-name /ecs/clickthepal-frontend --region $REGION 2>/dev/null || true

# Store secrets in SSM Parameter Store
echo "Storing secrets in SSM Parameter Store..."
source .env

aws ssm put-parameter --name /clickthepal/jwt-secret --value "$JWT_SECRET" --type SecureString --region $REGION --overwrite 2>/dev/null || true
aws ssm put-parameter --name /clickthepal/shared-password --value "$SHARED_PASSWORD" --type SecureString --region $REGION --overwrite 2>/dev/null || true
aws ssm put-parameter --name /clickthepal/admin-password --value "$ADMIN_PASSWORD" --type SecureString --region $REGION --overwrite 2>/dev/null || true
aws ssm put-parameter --name /clickthepal/admin-phone --value "$ADMIN_PHONE" --type SecureString --region $REGION --overwrite 2>/dev/null || true

# Update task definition with account ID
echo "Updating task definition..."
sed "s/YOUR_ACCOUNT_ID/$ACCOUNT_ID/g" ecs-task-definition.json > ecs-task-definition-updated.json
sed -i "s/YOUR_S3_BUCKET/$S3_BUCKET/g" ecs-task-definition-updated.json

echo "Infrastructure setup complete!"
echo "Next steps:"
echo "1. Update YOUR_DOMAIN in ecs-task-definition-updated.json"
echo "2. Run ./deploy.sh to build and push images"
echo "3. Create ECS service with the task definition"
