#!/bin/bash
set -e

REGION="us-east-1"
CLUSTER_NAME="clickthepal-cluster"
SERVICE_NAME="clickthepal-service"
TASK_FAMILY="clickthepal-task"

# You need to provide these
VPC_ID="YOUR_VPC_ID"
SUBNET_1="YOUR_SUBNET_1"
SUBNET_2="YOUR_SUBNET_2"
SECURITY_GROUP="YOUR_SECURITY_GROUP"

# Register task definition
echo "Registering task definition..."
aws ecs register-task-definition --cli-input-json file://ecs-task-definition-updated.json --region $REGION

# Create or update service
echo "Creating/updating ECS service..."
aws ecs describe-services --cluster $CLUSTER_NAME --services $SERVICE_NAME --region $REGION 2>/dev/null | grep -q $SERVICE_NAME && {
  echo "Service exists, updating..."
  aws ecs update-service \
    --cluster $CLUSTER_NAME \
    --service $SERVICE_NAME \
    --task-definition $TASK_FAMILY \
    --force-new-deployment \
    --region $REGION
} || {
  echo "Creating new service..."
  aws ecs create-service \
    --cluster $CLUSTER_NAME \
    --service-name $SERVICE_NAME \
    --task-definition $TASK_FAMILY \
    --desired-count 1 \
    --launch-type FARGATE \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET_1,$SUBNET_2],securityGroups=[$SECURITY_GROUP],assignPublicIp=ENABLED}" \
    --region $REGION
}

echo "Service created/updated successfully!"
